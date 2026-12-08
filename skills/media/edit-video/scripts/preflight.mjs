// Step 3: look at every file before any heavy work, and make the work folder.
//   node <skill>/scripts/preflight.mjs <file or folder> [...] [--work <folder>] [--name <project>] [--copy] [--plan PLAN.md] [--json]
// For each video: its length, size, picture (codec, size, frame rate, variable frame rate) and whether it has sound.
// Then the space the job needs against what is free, and a warning for files in OneDrive or another cloud folder
// (cloud-only placeholders, sync locks). A cloud-only placeholder is not read here (reading it downloads all of it,
// with no progress): --copy copies the files into <work>/source/ first, with progress, then reads the copies.
// The originals are never changed, moved or written next to.
// Writes <work>/manifest.json (run it again any time: done work is kept). The work folder defaults to
// VideoWork/<name> in the user's home, named after the video (one file) or the folder (a folder of files); a folder
// that is not empty must already hold a manifest.json for these same files. A folder that holds another job is
// refused, with a free name to pass as --name, so two jobs never share one. While it runs it holds <work>/.lock, so
// a second run on the same folder waits its turn (it is refused). The manifest also pins the HyperFrames version
// for the whole job (tools/hyperframes.md). It copies the plan (--plan, or PLAN.md in the current folder) to
// <work>/PLAN.md.
import fs from 'node:fs';
import path from 'node:path';
import { pipeline } from 'node:stream/promises';
import { pathToFileURL } from 'node:url';
import { args, resolveHome, defaultWorkRoot, saveManifest, loadManifest, probe, freeBytes, gb, isInside, workPath, renameRetry, VIDEO_EXT, mbpsFor, WIN, readJson, lockHolder, lockWork, inUse, LOCK } from './media.mjs';
import { cloudFolder, cloudOnly } from './cloud.mjs';
import { clock, slug } from './timeline.mjs';
import { pinHyperframes } from './transcribe.mjs';

const natural = (a, b) => a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' });

function listVideos(inputs) {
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

// The copy keeps the original's times, so a later run can tell an up-to-date copy (same size and time) from a stale one.
async function copyWithProgress(from, to, label) {
  fs.mkdirSync(path.dirname(to), { recursive: true });
  const st = fs.statSync(from); let done = 0; let last = 0;
  const part = `${to}.part`;
  const rs = fs.createReadStream(from);
  rs.on('data', (c) => { done += c.length; if (Date.now() - last > 4000) { last = Date.now(); console.error(`copy ${label}: ${Math.round((done / st.size) * 100)}%`); } });
  await pipeline(rs, fs.createWriteStream(part));
  fs.utimesSync(part, st.atime, st.mtime);
  renameRetry(part, to);
}
// Some file systems keep times to 2 s.
export const sameCopy = (a, b) => a.size === b.size && Math.abs(a.mtimeMs - b.mtimeMs) < 2000;

// The work folder to use: an empty or new folder, or one with a manifest.json for these files (this job's, from an
// earlier run). Anything else is refused: someone's folder, or another job's work folder.
export function checkWorkFolder(work, given, files = null, { holder = lockHolder } = {}) {
  if (!fs.existsSync(work)) return;
  if (!fs.statSync(work).isDirectory()) throw new Error(`${work} is a file, not a folder`);
  const h = holder(work);
  if (h) throw new Error(inUse(work, h));
  const mf = path.join(work, 'manifest.json');
  if (fs.existsSync(mf)) {
    if (files && !sameJob(readManifestSources(mf), files)) throw new Error(`${work} is the work folder of another job (other files): ${given ? 'pick a new folder with --work' : 'pick another name with --name, or a folder with --work'}`);
    return;
  }
  if (!fs.readdirSync(work).filter((f) => f !== LOCK).length) return;
  throw new Error(`${work} is not empty and has no manifest.json, so it is not a work folder from this skill: ${given ? 'pick an empty or new folder with --work' : 'pick another name with --name, or a folder with --work'}`);
}
const readManifestSources = (mf) => readJson(mf, {}).sources || [];
// The same job: the earlier manifest lists at least one of these files (a rerun, or a file added to the job).
const sameKey = (p) => (WIN ? path.resolve(p).toLowerCase() : path.resolve(p));
export function sameJob(sources, files) {
  const have = new Set(sources.map((s) => s.original && sameKey(s.original)).filter(Boolean));
  return files.some((f) => have.has(sameKey(f)));
}
// The default name: the video's own name for one file, the folder's name for a folder (or for several files).
export function jobName(inputs, files, isDir = (p) => fs.statSync(p).isDirectory()) {
  const first = inputs[0];
  if (isDir(first)) return path.basename(first);
  return files.length === 1 ? path.basename(first, path.extname(first)) : path.basename(path.dirname(first));
}
// The default work folder: VideoWork/<name>, when it is new, empty or this job's. Another job's folder is refused,
// never renamed behind the user's back: the error names a free name to pass as --name.
const usable = (work, files) => {
  if (!fs.existsSync(work)) return true;
  const mf = path.join(work, 'manifest.json');
  return fs.existsSync(mf) ? sameJob(readManifestSources(mf), files) : fs.statSync(work).isDirectory() && !fs.readdirSync(work).filter((f) => f !== LOCK).length;
};
export function freeWorkFolder(root, name, files) {
  const work = path.join(root, name);
  if (usable(work, files)) return work;
  let i = 2;
  while (!usable(path.join(root, `${name}-${i}`), files)) i++;
  throw new Error(`${work} is the work folder of another job (other files). Ask the user, then run again with --name ${name}-${i} (a new folder), or --work <folder>`);
}

// The plan the user saw (check-setup.mjs --plan) goes with the job: --plan <file>, else PLAN.md in this folder.
export function copyPlan(work, given, cwd = process.cwd()) {
  const from = given && given !== true ? resolveHome(given) : path.join(cwd, 'PLAN.md');
  const to = path.join(work, 'PLAN.md');
  if (!fs.existsSync(from) || path.resolve(from) === path.resolve(to)) return null;
  fs.copyFileSync(from, to);
  return to;
}

async function main() {
  const { flags, rest } = args();
  if (!rest.length) throw new Error('usage: node preflight.mjs <file or folder> [...] [--work <folder>] [--name <project>] [--copy] [--plan PLAN.md] [--json]');
  const files = listVideos(rest);
  if (!files.length) throw new Error(`no video files in ${rest.join(', ')}`);
  const name = slug(flags.name || jobName(rest.map(resolveHome), files)) || 'video-edit';
  const work = flags.work ? resolveHome(flags.work) : freeWorkFolder(defaultWorkRoot(), name, files);
  checkWorkFolder(work, Boolean(flags.work), files);
  const inWork = files.filter((f) => isInside(work, f));
  if (inWork.length) throw new Error(`${inWork.map((f) => path.basename(f)).join(', ')} ${inWork.length > 1 ? 'are' : 'is'} inside the work folder ${work}: keep the footage outside it (the work folder gets cleaned up), or pick another --work`);
  fs.mkdirSync(work, { recursive: true });
  lockWork(work, 'preflight');
  const old = fs.existsSync(path.join(work, 'manifest.json')) ? loadManifest(work) : null;
  const warnings = [];
  const sources = [];
  let nextId = 1 + Math.max(0, ...(old?.sources || []).map((s) => Number(s.id.slice(1)) || 0));
  const copy = Boolean(flags.copy);
  for (const f of files) {
    const prev = old?.sources.find((s) => s.original === f);
    const st = fs.statSync(f);
    const s = { id: prev?.id || `s${nextId++}`, name: path.basename(f), original: f, path: prev?.path || f, size: st.size, mtimeMs: Math.round(st.mtimeMs) };
    const cloud = cloudFolder(f);
    if (cloud) s.cloud = cloud;
    if (cloud && WIN) s.cloudOnly = cloudOnly(f);
    // a copy made from an older version of the file is not used
    if (s.path !== f && !(fs.existsSync(s.path) && sameCopy(fs.statSync(s.path), st))) s.path = f;
    // reading a cloud-only placeholder downloads all of it: leave it to --copy, which shows progress
    if (s.cloudOnly && s.path === f) s.deferred = true;
    else { try { Object.assign(s, probe(s.path)); } catch (e) { s.error = String(e.stderr || e.message).trim().split('\n').pop(); } }
    // a changed file starts again; the same file keeps its done work
    s.done = prev && prev.size === s.size && prev.mtimeMs === s.mtimeMs ? prev.done || {} : {};
    sources.push(s);
  }
  const cloudy = sources.filter((s) => s.cloud);
  const free = freeBytes(work);
  const needFor = () => {
    const good = sources.filter((s) => !s.error && !s.deferred);
    const height = Math.min(1080, good.length ? Math.max(...good.map((s) => s.video?.height || 720)) : 720);
    return spaceNeeded({ seconds: good.reduce((a, s) => a + s.duration, 0), bytes: sources.filter((s) => !s.error).reduce((a, s) => a + s.size, 0), copy, height });
  };

  if (copy) {
    if (free !== null && free < needFor()) throw new Error(`not copying: about ${gb(needFor())} needed, ${gb(free)} free`);
    for (const s of sources.filter((x) => !x.error)) {
      const to = workPath(work, 'source', `${s.id}-${s.name}`);
      if (!(fs.existsSync(to) && sameCopy(fs.statSync(to), fs.statSync(s.original)))) await copyWithProgress(s.original, to, s.name);
      s.path = to;
      if (s.deferred) { delete s.deferred; try { Object.assign(s, probe(to)); } catch (e) { s.error = String(e.stderr || e.message).trim().split('\n').pop(); } }
    }
  }
  const good = sources.filter((s) => !s.error && !s.deferred);
  const seconds = good.reduce((a, s) => a + s.duration, 0);
  const bytes = sources.filter((s) => !s.error).reduce((a, s) => a + s.size, 0);
  const need = needFor();
  const workCloud = cloudFolder(work);

  for (const s of sources) {
    if (s.deferred) warnings.push(`${s.name}: a cloud-only placeholder in ${s.cloud}, not read yet (reading it downloads it): run again with --copy`);
    else if (s.error) warnings.push(`${s.name}: ffprobe cannot read it (${s.error})${s.cloud ? ': it may be a cloud-only placeholder; copy it with --copy or make it "Always keep on this device"' : ''}`);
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

  // one HyperFrames version for the whole job: a release that comes out mid-job can't break it
  const hyperframes = pinHyperframes(old?.hyperframes);
  const manifest = { version: 1, name, work, created: old?.created || new Date().toISOString(), ...(hyperframes ? { hyperframes } : {}), sources };
  saveManifest(work, manifest);
  if (flags.plan && flags.plan !== true && !fs.existsSync(resolveHome(flags.plan))) warnings.push(`no plan file at ${resolveHome(flags.plan)}, so none was copied to the work folder`);
  copyPlan(work, flags.plan);

  const report = { work, files: sources.length, length: clock(seconds, 0), size: gb(bytes), need: gb(need), free: free === null ? 'unknown' : gb(free), copied: copy, warnings,
    sources: sources.map((s) => ({ id: s.id, name: s.name, length: s.duration ? clock(s.duration, 0) : null, size: s.size ? gb(s.size) : null,
      picture: s.video ? `${s.video.codec} ${s.video.width}x${s.video.height} ${s.video.fps} fps${s.video.vfr ? ' (variable)' : ''}` : null,
      sound: s.audio ? `${s.audio.codec} ${s.audio.channels} ch` : null, ...(s.cloud ? { cloud: s.cloud + (s.cloudOnly ? ', cloud-only' : '') } : {}), ...(s.error ? { error: s.error } : {}), ...(s.deferred ? { error: 'cloud-only, not read yet' } : {}) })) };
  if (flags.json) { console.log(JSON.stringify(report, null, 1)); return; }
  console.log(`work folder: ${work}`);
  if (manifest.hyperframes) console.log(`hyperframes: ${manifest.hyperframes} for this whole job (scripts/hf.mjs and the other scripts use it)`);
  for (const s of report.sources) console.log(`${s.id}  ${s.name}  ${s.error ? `ERROR ${s.error}` : `${s.length}  ${s.size}  ${s.picture || 'no picture'}  ${s.sound || 'NO SOUND'}${s.cloud ? `  [${s.cloud}]` : ''}`}`);
  console.log(`total: ${report.files} files, ${report.length}, ${report.size}; needs about ${report.need}, free ${report.free}`);
  for (const w of warnings) console.log(`warning: ${w}`);
  console.log(warnings.length ? 'ready: check the warnings above with the user' : 'ready: yes');
}

if (process.argv[1] && import.meta.url === pathToFileURL(fs.realpathSync(process.argv[1])).href) {
  main().catch((e) => { console.error(`preflight: ${e.message}`); process.exit(1); });
}
