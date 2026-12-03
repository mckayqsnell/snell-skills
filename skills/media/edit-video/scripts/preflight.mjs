// Step 3: look at every file before any heavy work, and make the work folder.
//   node <skill>/scripts/preflight.mjs <file or folder> [...] [--work <folder>] [--name <project>] [--copy] [--json]
// For each video: its length, size, picture (codec, size, frame rate, variable frame rate) and whether it has sound.
// Then the space the job needs against what is free, and a warning for files in OneDrive or another cloud folder
// (cloud-only placeholders, sync locks). --copy copies the files into <work>/source/ first (reading the originals
// only). The originals are never changed, moved or written next to.
// Writes <work>/manifest.json (run it again any time: done work is kept). The work folder defaults to
// C:\VideoWork\<name> on Windows and ~/VideoWork/<name> elsewhere.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pipeline } from 'node:stream/promises';
import { pathToFileURL } from 'node:url';
import { args, resolveHome, defaultWorkRoot, readJson, saveManifest, probe, freeBytes, gb, cloudFolder, cloudOnly, VIDEO_EXT, mbpsFor, WIN } from './media.mjs';
import { clock, slug } from './timeline.mjs';

const natural = (a, b) => a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' });

export function listVideos(inputs) {
  const out = [];
  for (const raw of inputs) {
    const p = resolveHome(raw);
    if (!fs.existsSync(p)) throw new Error(`not found: ${p}`);
    if (fs.statSync(p).isDirectory()) out.push(...fs.readdirSync(p).filter((f) => VIDEO_EXT.test(f) && !f.startsWith('.')).sort(natural).map((f) => path.join(p, f)));
    else out.push(p);
  }
  return [...new Set(out)];
}

// Space for the job: 16 kHz audio of everything, copies if asked, and the render (its pieces, the video and the
// clips, about 3 times what is kept; most edits keep well under 60%), plus 2 GB to spare.
export function spaceNeeded({ seconds, bytes, copy, height = 1080 }) {
  const rate = (mbpsFor(height) * 1e6) / 8 + 24000; // picture and sound, bytes a second
  return Math.round(seconds * 32000 + (copy ? bytes : 0) + 3 * rate * seconds * 0.6 + 2e9);
}

async function copyWithProgress(from, to, label) {
  fs.mkdirSync(path.dirname(to), { recursive: true });
  const total = fs.statSync(from).size; let done = 0; let last = 0;
  const part = `${to}.part`;
  const rs = fs.createReadStream(from);
  rs.on('data', (c) => { done += c.length; if (Date.now() - last > 4000) { last = Date.now(); console.error(`copy ${label}: ${Math.round((done / total) * 100)}%`); } });
  await pipeline(rs, fs.createWriteStream(part));
  fs.renameSync(part, to);
}

async function main() {
  const { flags, rest } = args();
  if (!rest.length) throw new Error('usage: node preflight.mjs <file or folder> [...] [--work <folder>] [--name <project>] [--copy] [--json]');
  const files = listVideos(rest);
  if (!files.length) throw new Error(`no video files in ${rest.join(', ')}`);
  const first = resolveHome(rest[0]);
  const name = slug(flags.name || (fs.statSync(first).isDirectory() ? path.basename(first) : path.basename(path.dirname(first)))) || 'video-edit';
  let work = flags.work ? resolveHome(flags.work) : path.join(defaultWorkRoot(), name);
  try { fs.mkdirSync(work, { recursive: true }); } catch (e) {
    if (flags.work) throw e;
    work = path.join(os.homedir(), 'VideoWork', name); fs.mkdirSync(work, { recursive: true }); // C:\ may be locked down
  }
  const old = readJson(path.join(work, 'manifest.json'), null);
  const warnings = [];
  const sources = [];
  let nextId = 1 + Math.max(0, ...(old?.sources || []).map((s) => Number(s.id.slice(1)) || 0));
  for (const f of files) {
    const prev = old?.sources.find((s) => s.original === f);
    const st = fs.statSync(f);
    const s = { id: prev?.id || `s${nextId++}`, name: path.basename(f), original: f, path: prev?.path || f };
    const cloud = cloudFolder(f);
    if (cloud) s.cloud = cloud;
    if (cloud && WIN) s.cloudOnly = cloudOnly(f);
    try { Object.assign(s, probe(f)); } catch (e) { s.error = String(e.stderr || e.message).trim().split('\n').pop(); }
    // a changed file starts again; the same file keeps its done work
    s.mtimeMs = Math.round(st.mtimeMs);
    s.done = prev && prev.size === s.size && prev.mtimeMs === s.mtimeMs ? prev.done || {} : {};
    if (prev && s.path !== f && !fs.existsSync(s.path)) s.path = f;
    sources.push(s);
  }
  const good = sources.filter((s) => !s.error);
  const seconds = good.reduce((a, s) => a + s.duration, 0);
  const bytes = good.reduce((a, s) => a + s.size, 0);
  const cloudy = sources.filter((s) => s.cloud);
  const copy = Boolean(flags.copy);
  const need = spaceNeeded({ seconds, bytes, copy, height: Math.min(1080, Math.max(...good.map((s) => s.video?.height || 720))) });
  const free = freeBytes(work);
  const workCloud = cloudFolder(work);

  for (const s of sources) {
    if (s.error) warnings.push(`${s.name}: ffprobe cannot read it (${s.error})${s.cloud ? ': it may be a cloud-only placeholder; copy it with --copy or make it "Always keep on this device"' : ''}`);
    else {
      if (!s.video) warnings.push(`${s.name}: no picture (audio only)`);
      if (!s.audio) warnings.push(`${s.name}: no sound, so it cannot be transcribed: ask what is in it`);
      if (s.video?.vfr) warnings.push(`${s.name}: variable frame rate (common from phones and screen recorders); the render makes it constant, nothing to do now`);
    }
  }
  const sizes = new Set(good.filter((s) => s.video).map((s) => `${s.video.width}x${s.video.height}@${Math.round(s.video.fps)}`));
  if (sizes.size > 1) warnings.push(`the files differ in size or frame rate (${[...sizes].join(', ')}); the render fits them all to one`);
  if (cloudy.length && !copy) warnings.push(`${cloudy.length} of ${sources.length} files are in ${cloudy[0].cloud}${cloudy.some((s) => s.cloudOnly) ? ' and some are cloud-only placeholders' : ''}: reading them can stall while they download, and a sync can lock them. Offer to copy them to the work folder first (run again with --copy; the originals stay as they are)`);
  if (workCloud) warnings.push(`the work folder ${work} is inside ${workCloud}: pick one outside it (--work), such as ${defaultWorkRoot()}`);
  if (free !== null && free < need) warnings.push(`not enough space: the job needs about ${gb(need)} and ${gb(free)} is free on the drive with ${work}`);

  if (copy) {
    if (free !== null && free < need) throw new Error(`not copying: about ${gb(need)} needed, ${gb(free)} free`);
    for (const s of good) {
      const to = path.join(work, 'source', `${s.id}-${s.name}`);
      if (!(fs.existsSync(to) && fs.statSync(to).size === s.size)) await copyWithProgress(s.original, to, s.name);
      s.path = to;
    }
  }
  const manifest = { version: 1, name, work, created: old?.created || new Date().toISOString(), sources };
  saveManifest(work, manifest);

  const report = { work, files: sources.length, length: clock(seconds, 0), size: gb(bytes), need: gb(need), free: free === null ? 'unknown' : gb(free), copied: copy, warnings,
    sources: sources.map((s) => ({ id: s.id, name: s.name, length: s.duration ? clock(s.duration, 0) : null, size: s.size ? gb(s.size) : null,
      picture: s.video ? `${s.video.codec} ${s.video.width}x${s.video.height} ${s.video.fps} fps${s.video.vfr ? ' (variable)' : ''}` : null,
      sound: s.audio ? `${s.audio.codec} ${s.audio.channels} ch` : null, ...(s.cloud ? { cloud: s.cloud + (s.cloudOnly ? ', cloud-only' : '') } : {}), ...(s.error ? { error: s.error } : {}) })) };
  if (flags.json) { console.log(JSON.stringify(report, null, 1)); return; }
  console.log(`work folder: ${work}`);
  for (const s of report.sources) console.log(`${s.id}  ${s.name}  ${s.error ? `ERROR ${s.error}` : `${s.length}  ${s.size}  ${s.picture || 'no picture'}  ${s.sound || 'NO SOUND'}${s.cloud ? `  [${s.cloud}]` : ''}`}`);
  console.log(`total: ${report.files} files, ${report.length}, ${report.size}; needs about ${report.need}, free ${report.free}`);
  for (const w of warnings) console.log(`warning: ${w}`);
  console.log(warnings.length ? 'ready: check the warnings above with the user' : 'ready: yes');
}

if (process.argv[1] && import.meta.url === pathToFileURL(fs.realpathSync(process.argv[1])).href) {
  main().catch((e) => { console.error(`preflight: ${e.message}`); process.exit(1); });
}
