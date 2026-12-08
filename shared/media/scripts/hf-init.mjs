// Synced from shared/media/scripts/hf-init.mjs by pnpm run shared: edit it there.
// Starts a HyperFrames project without HyperFrames' agent files (tools/hyperframes.md "Start a project").
//   node <skill>/scripts/hf-init.mjs <folder> [--yes-download] [other init options, like --resolution portrait]
//   node <skill>/scripts/hf-init.mjs <folder> --gsap [--yes-download]   only the GSAP step below, for a project made earlier
// HyperFrames' init always writes CLAUDE.md and AGENTS.md, and has no flag to skip them. An agent's safety check can
// refuse a command that writes agent instructions. So this runs init in a temp folder, copies every other file into
// <folder> (made if missing), and deletes the temp folder. A file that is already in <folder> is never replaced.
// It uses the job's HyperFrames version: manifest.json (edit-video) or demo-video.json (demo-video) in <folder> or the
// folder above it, else HYPERFRAMES_VERSION, else the newest. It downloads nothing unless given --yes-download.
// GSAP: init links it from a CDN, which fetches it at every render. HyperFrames ships its own copy, so this copies that
// one to assets/gsap.min.js and links it, with no download and no ask. Only if no copy is here does it download, and
// only with --yes-download (the HyperFrames ask names GSAP too). Without it, it says what to ask. Never curl it.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { readJson } from './read-json.mjs';
import { hf, pinHyperframes, DownloadNeeded, NEEDS_DOWNLOAD, npxModules, newerFirst } from './transcribe.mjs';

// The files init makes that this job never needs: they are instructions for an agent, not part of the video.
export const SKIP = new Set(['CLAUDE.md', 'AGENTS.md']);

// The version saved for this job, from the folder or the one above it.
export function savedVersion(dir) {
  for (const d of [dir, path.dirname(dir)]) {
    for (const f of ['manifest.json', 'demo-video.json']) {
      try { const v = readJson(path.join(d, f), {})?.hyperframes; if (v) return v; } catch { /* not JSON */ }
    }
  }
  return null;
}

// Copies what init made, without the agent files and without replacing anything. Returns the files copied.
export function copyProject(from, to) {
  const clash = fs.readdirSync(from).filter((f) => !SKIP.has(f) && fs.existsSync(path.join(to, f)));
  if (clash.length) throw new Error(`${to} already has ${clash.join(', ')}: pick a new or empty folder`);
  fs.mkdirSync(to, { recursive: true });
  const copied = [];
  for (const f of fs.readdirSync(from)) {
    if (SKIP.has(f)) continue;
    fs.cpSync(path.join(from, f), path.join(to, f), { recursive: true });
    copied.push(f);
  }
  return copied;
}

// GSAP from a CDN in the project's HTML files: [{ file, url }].
const GSAP_CDN = /(<script\b[^>]*\bsrc=["'])(https?:\/\/[^"']*\/gsap@[^/"']+\/dist\/gsap(?:\.min)?\.js)(["'])/gi;
function htmlFiles(dir, depth = 2) {
  let out = [];
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (e.name === 'node_modules' || e.name.startsWith('.')) continue;
    const f = path.join(dir, e.name);
    if (e.isDirectory() && depth > 0) out = out.concat(htmlFiles(f, depth - 1));
    else if (e.isFile() && /\.html?$/i.test(e.name)) out.push(f);
  }
  return out;
}
export function gsapLinks(dir) {
  return htmlFiles(dir).flatMap((file) => [...fs.readFileSync(file, 'utf8').matchAll(GSAP_CDN)].map((m) => ({ file, url: m[2] })));
}

// The GSAP files HyperFrames ships (hyperframes/dist/vendor/npm/gsap@<v>/dist/gsap.min.js), newest first.
export function vendoredGsap({ modules = npxModules } = {}) {
  const found = [];
  for (const m of modules()) {
    const vendor = path.join(m, 'hyperframes', 'dist', 'vendor', 'npm');
    let names = [];
    try { names = fs.readdirSync(vendor); } catch { continue; }
    for (const n of names) {
      const v = /^gsap@(\d+\.\d+\.\d+)$/.exec(n)?.[1];
      const file = path.join(vendor, n, 'dist', 'gsap.min.js');
      if (v && fs.existsSync(file)) found.push({ version: v, file });
    }
  }
  return found.sort((a, b) => newerFirst(a.version, b.version));
}
const isGsap = (body) => body.length >= 1000 && body.length <= 2e6 && /gsap/i.test(body.subarray(0, 4000).toString('utf8'));

// Links every CDN GSAP to <dir>/assets/gsap.min.js. It copies HyperFrames' own GSAP first (the version the link names
// if it has it), and downloads only if there is none and download is allowed.
// Returns { links, saved, linked, ask } where ask is the note to give when it may not download.
export async function localGsap(dir, { download = false, fetcher = fetch, vendored = vendoredGsap } = {}) {
  const links = gsapLinks(dir);
  const local = path.join(dir, 'assets', 'gsap.min.js');
  if (!links.length) return { links: 0, saved: false, linked: 0, ask: null };
  let saved = false;
  if (!fs.existsSync(local)) {
    const want = /gsap@(\d+\.\d+\.\d+)/.exec(links[0].url)?.[1];
    const have = vendored();
    const copy = have.find((g) => g.version === want) || have[0];
    const body = copy ? fs.readFileSync(copy.file) : null;
    if (body && isGsap(body)) {
      fs.mkdirSync(path.dirname(local), { recursive: true });
      fs.writeFileSync(local, body);
      saved = true;
    }
  }
  if (!fs.existsSync(local)) {
    if (!download) return { links: links.length, saved: false, linked: 0, ask: `The project links GSAP from a CDN (${links[0].url}), so every render would fetch it. GSAP is about 70 KB, by GreenSock, free to use. Ask the user, then run: node "<skill>/scripts/hf-init.mjs" "${dir}" --gsap --yes-download` };
    const r = await fetcher(links[0].url);
    if (!r.ok) throw new Error(`GSAP download failed (${r.status}) from ${links[0].url}`);
    const body = Buffer.from(await r.arrayBuffer());
    if (!isGsap(body)) throw new Error(`${links[0].url} did not return GSAP`);
    fs.mkdirSync(path.dirname(local), { recursive: true });
    fs.writeFileSync(local, body);
    saved = true;
  }
  let linked = 0;
  for (const file of new Set(links.map((l) => l.file))) {
    const rel = path.relative(path.dirname(file), local).split(path.sep).join('/');
    const text = fs.readFileSync(file, 'utf8').replace(GSAP_CDN, (_, a, _url, c) => { linked++; return `${a}${rel}${c}`; });
    fs.writeFileSync(file, text);
  }
  return { links: links.length, saved, linked, ask: null };
}

async function gsapStep(dir, yes) {
  const g = await localGsap(dir, { download: yes });
  if (g.ask) console.log(`gsap: ${g.ask}`);
  else if (g.links) console.log(`gsap: ${g.saved ? 'saved assets/gsap.min.js; ' : ''}${g.linked} link(s) now use the local copy`);
}

async function main() {
  const argv = process.argv.slice(2);
  const target = argv.find((a) => !a.startsWith('-'));
  if (!target) { console.error('usage: node hf-init.mjs <folder> [--yes-download] [--gsap] [other init options]'); process.exit(1); }
  const dir = path.resolve(target.replace(/^~(?=$|[\\/])/, os.homedir()));
  const yes = argv.includes('--yes-download');
  if (argv.includes('--gsap')) {
    try { await gsapStep(dir, yes); } catch (e) { console.error(`hf-init: ${e.message}`); process.exitCode = 1; }
    return;
  }
  const extra = argv.filter((a) => a !== target && a !== '--yes-download');
  const version = pinHyperframes(savedVersion(dir));
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'hf-init-'));
  const name = path.basename(dir);
  try {
    hf(['init', name, '--non-interactive', '--skip-skills', '--skill=hyperframes', ...extra], { cwd: tmp, env: { HYPERFRAMES_SKIP_SKILLS: '1' }, timeout: 300000 }, { download: yes });
    const copied = copyProject(path.join(tmp, name), dir);
    console.log(`made ${dir} with HyperFrames ${version || 'latest'}: ${copied.join(', ')} (no CLAUDE.md or AGENTS.md)`);
    await gsapStep(dir, yes);
  } catch (e) {
    if (e instanceof DownloadNeeded) { console.error(`hf-init: ${e.message}`); process.exitCode = NEEDS_DOWNLOAD; return; }
    console.error(`hf-init: ${String(e.stderr || e.message).trim().split('\n').slice(-3).join('\n')}`);
    process.exitCode = 1;
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(fs.realpathSync(process.argv[1])).href) main();
