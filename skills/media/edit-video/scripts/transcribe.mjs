// Synced from shared/media/scripts/transcribe.mjs by pnpm run shared: edit it there.
// Word times for any audio or video file, on this machine, through HyperFrames' transcribe (tools/transcribe.md).
//   import { transcribe } from './transcribe.mjs';
//   transcribe('raw/t1.mov')  ->  [{ text, start, end }, ...] in seconds; transcribe.last = { engine, model }
//   transcribe(file, { tmpDir })  scratch files go in tmpDir (a work folder) instead of the OS temp folder
//   transcribe(file, { yesDownload: true })  only after the user said yes: may download the CLI or a whisper model
// Also exports hf(args), which runs any HyperFrames CLI command, hyperframesStatus(), which checks without downloading,
// and pinHyperframes(), which fixes one HyperFrames version for a whole job.
import './tool-path.mjs'; // Windows: find tools installed a moment ago
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { readJson } from './read-json.mjs';

const run = (cmd, args, o = {}) => execFileSync(cmd, args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: 1 << 26, ...o });

// HyperFrames CLI: HYPERFRAMES_CLI is the plugin's scripts/plugin-cli.mjs (what the hyperframes skill runs), else
// npx with one exact version for the whole job (hfVersion). "latest" is not used for each call: when HyperFrames
// publishes a release mid-job, npx sees hyperframes@latest as a package not downloaded yet, and a long job dies.
// download: false never fetches the CLI (npx --no): it fails when that version is not downloaded yet.
// Telemetry is always off: HyperFrames honors HYPERFRAMES_NO_TELEMETRY and DO_NOT_TRACK.
export const NO_TELEMETRY = { HYPERFRAMES_NO_TELEMETRY: '1', DO_NOT_TRACK: '1' };

// Codex runs commands in a macOS sandbox (CODEX_SANDBOX=seatbelt) where the Google Chrome or Edge app cannot start:
// it aborts, and macOS shows "Google Chrome quit unexpectedly" each time. A headless shell (no app bundle) works.
export const guiBlocked = (env = process.env, platform = process.platform) => platform === 'darwin' && Boolean(env.CODEX_SANDBOX);
// The newest chrome-headless-shell already here (HyperFrames' or Playwright's), or null. Looks only: no download.
export function headlessShell({ env = process.env, home = os.homedir() } = {}) {
  if (env.HYPERFRAMES_BROWSER_PATH && fs.existsSync(env.HYPERFRAMES_BROWSER_PATH)) return env.HYPERFRAMES_BROWSER_PATH;
  const roots = [path.join(home, '.cache', 'hyperframes', 'chrome', 'chrome-headless-shell'), path.join(home, 'Library', 'Caches', 'ms-playwright')];
  const found = [];
  for (const r of roots) {
    let dirs = [];
    try { dirs = fs.readdirSync(r); } catch { continue; }
    for (const d of dirs) {
      for (const sub of ['chrome-headless-shell-mac-arm64', 'chrome-headless-shell-mac-x64']) {
        const f = path.join(r, d, sub, 'chrome-headless-shell');
        if (fs.existsSync(f)) found.push(f);
      }
    }
  }
  return found.sort().pop() || null;
}
// In that sandbox, point HyperFrames at a headless shell, so it never falls back to the Chrome app.
export function sandboxBrowserEnv(env = process.env) {
  if (!guiBlocked(env) || env.HYPERFRAMES_BROWSER_PATH) return {};
  const shell = headlessShell({ env });
  return shell ? { HYPERFRAMES_BROWSER_PATH: shell } : {};
}
const VERSION = /^\d+\.\d+\.\d+(?:-[\w.]+)?$/;
// The newest HyperFrames on npm (a lookup, not a download), or null offline.
export function npmView(pkg = 'hyperframes', { platform = process.platform, npmCli = () => winNodeJs('npm-cli.js', 'npm.cmd') } = {}) {
  const js = platform === 'win32' ? npmCli() : null;
  try {
    const out = js ? run(process.execPath, [js, 'view', pkg, 'version'], { timeout: 30000 }) : run('npm', ['view', pkg, 'version'], { timeout: 30000 });
    const v = String(out).trim().split('\n').pop();
    return VERSION.test(v) ? v : null;
  } catch { return null; }
}
// Newer first: -1 when a is newer than b, 1 when older, 0 when the same.
export const newerFirst = (a, b) => {
  const n = (v) => String(v).split(/[.-]/).map((x) => (/^\d+$/.test(x) ? Number(x) : 0));
  const x = n(a); const y = n(b);
  for (let i = 0; i < Math.max(x.length, y.length); i++) if ((x[i] || 0) !== (y[i] || 0)) return (y[i] || 0) - (x[i] || 0);
  return 0;
};
// The HyperFrames versions already downloaded (npx's cache), newest first. Looking costs nothing and needs no network.
// Every node_modules folder in npx's cache (where npx keeps what it downloaded).
export function npxModules({ env = process.env, platform = process.platform, home = os.homedir() } = {}) {
  const caches = [env.npm_config_cache, platform === 'win32' && env.LOCALAPPDATA ? path.join(env.LOCALAPPDATA, 'npm-cache') : null, path.join(home, '.npm')].filter(Boolean);
  const out = [];
  for (const c of caches) {
    let dirs = [];
    try { dirs = fs.readdirSync(path.join(c, '_npx')); } catch { continue; }
    for (const d of dirs) out.push(path.join(c, '_npx', d, 'node_modules'));
  }
  return out;
}
export function hfCached({ env = process.env, platform = process.platform, home = os.homedir() } = {}) {
  const found = new Set();
  for (const m of npxModules({ env, platform, home })) {
    const v = readJson(path.join(m, 'hyperframes', 'package.json'), {}).version;
    if (VERSION.test(String(v || ''))) found.add(v);
  }
  return [...found].sort(newerFirst);
}
// The version this job uses: HYPERFRAMES_VERSION (a work folder's manifest sets it, see pinHyperframes), else the
// newest one already downloaded, so a person who has HyperFrames is never asked again because a release came out.
// With none downloaded: the newest on npm, looked up once per run. Offline: "latest". hfUpdate says if a newer one is out.
let newest;
export function hfVersion({ env = process.env, view = npmView, cached = hfCached } = {}) {
  if (VERSION.test(String(env.HYPERFRAMES_VERSION || ''))) return env.HYPERFRAMES_VERSION;
  const have = cached({ env })[0];
  if (have) return have;
  if (newest === undefined) newest = view() || null;
  return newest || 'latest';
}
// { have, latest } when npm has a newer HyperFrames than the newest downloaded one, else null. Offer it once; never
// required: the job runs on the one here.
export function hfUpdate({ env = process.env, view = npmView, cached = hfCached } = {}) {
  const have = cached({ env })[0];
  if (!have) return null;
  const latest = view();
  return latest && newerFirst(latest, have) < 0 ? { have, latest } : null;
}
export const hfPackage = (v = hfVersion()) => `hyperframes@${v}`;
// Pin the version for a job: the one saved in its record (a manifest, demo-video.json) wins; else the newest now.
// Returns the version to save back, and sets HYPERFRAMES_VERSION so every later call in this run uses it.
export function pinHyperframes(saved, { env = process.env, view = npmView, cached = hfCached } = {}) {
  const v = VERSION.test(String(saved || '')) ? saved : hfVersion({ env, view, cached });
  if (VERSION.test(v)) env.HYPERFRAMES_VERSION = v;
  return VERSION.test(v) ? v : null;
}
export function hfCommand(args, { download = true, platform = process.platform, npxCli = winNpxCli, cli = process.env.HYPERFRAMES_CLI, version } = {}) {
  if (cli) return [process.execPath, [cli, ...args]];
  const npxArgs = [download ? '--yes' : '--no', '--', hfPackage(version), ...args];
  if (platform !== 'win32') return ['npx', npxArgs];
  // On Windows npx is a .cmd that Node only starts through cmd.exe, which would read "&" or "|" in a line's text or a
  // path as shell syntax. Run npm's own npx-cli.js with node instead, and never fall back to a shell.
  const js = npxCli();
  if (!js) throw new Error('could not find npm\'s npx-cli.js; reinstall Node LTS, or set HYPERFRAMES_CLI to the hyperframes plugin\'s scripts/plugin-cli.mjs');
  return [process.execPath, [js, ...npxArgs]];
}
export function hf(args, o = {}, { download = true } = {}) {
  const [cmd, list] = hfCommand(args, { download });
  try {
    return run(cmd, list, { ...o, env: { ...process.env, ...sandboxBrowserEnv(), ...(o.env || {}), ...NO_TELEMETRY } });
  } catch (e) {
    // npm's words for "this version is not downloaded yet": say it plainly
    if (/npx canceled due to missing packages/i.test(String(e.stderr || e.message))) throw new DownloadNeeded(`HyperFrames ${hfVersion()}`, 'about 30 MB', hyperframesFix());
    throw e;
  }
}

// npx-cli.js (or npm-cli.js) next to node.exe (the Node installer), else next to whichever npx.cmd is on PATH
// (nvm-windows, Volta, scoop).
export function winNodeJs(file, cmd, exists = fs.existsSync, where = () => run('where', [cmd])) {
  const rel = path.join('node_modules', 'npm', 'bin', file);
  const dirs = [path.dirname(process.execPath)];
  try { dirs.push(...String(where()).split(/\r?\n/).filter(Boolean).map((p) => path.dirname(p.trim()))); } catch { /* none on PATH */ }
  return dirs.map((d) => path.join(d, rel)).find((p) => exists(p)) || null;
}
export const winNpxCli = (exists, where) => winNodeJs('npx-cli.js', 'npx.cmd', exists, where);

// Whether HyperFrames' Parakeet model is downloaded. On Windows it is the only engine that works out of the box:
// whisper.cpp would be built from source there (CMake and Visual Studio's C++ tools).
// It never downloads anything: with no CLI downloaded yet it says false (hyperframesStatus() tells the two apart).
// A yes is remembered for this process: a long job transcribes many pieces.
let parakeetYes = false;
export function parakeetInstalled() {
  if (parakeetYes) return true;
  try { parakeetYes = JSON.parse(String(hf(['models', 'list', '--json'], {}, { download: false }))).models.some((m) => m.engine === 'parakeet' && m.installed); } catch { return false; }
  return parakeetYes;
}
// The fix lines: install.mjs, which runs the job's exact version, so what the user says yes to is what every later
// call runs. A copy with no install.mjs next to it (a demo workspace's recorder/) names the npx line instead.
const INSTALL = path.join(path.dirname(fileURLToPath(import.meta.url)), 'install.mjs');
// Every HyperFrames line handed to a person or an agent turns telemetry off first, so a pasted line sends nothing.
export function hfLine(args, { version = hfVersion(), platform = process.platform, download = true } = {}) {
  const npx = `${platform === 'win32' ? 'npx.cmd' : 'npx'} ${download ? '--yes' : '--no'} -- ${hfPackage(version)} ${args.join(' ')}`;
  return platform === 'win32' ? `$env:HYPERFRAMES_NO_TELEMETRY='1'; $env:DO_NOT_TRACK='1'; ${npx}` : `HYPERFRAMES_NO_TELEMETRY=1 DO_NOT_TRACK=1 ${npx}`;
}
const installLine = (id, args, v, o) => ((o.install ?? fs.existsSync(INSTALL)) ? `node "${INSTALL}" ${id} --agreed` : hfLine(args, { version: v, platform: o.platform }));
export const parakeetFix = (v = hfVersion(), o = {}) => `${installLine('parakeet', ['models', 'install', 'parakeet'], v, o)}   (one time, about 640 MB; only after a clear yes: tools/install.md)`;
export const hyperframesFix = (v = hfVersion(), o = {}) => `${installLine('hyperframes', ['--version'], v, o)}   (downloads HyperFrames ${v}, about 30 MB; only after a clear yes: tools/install.md)`;
export const WHISPER_NOTE = 'no speech model downloaded: the first transcribe downloads whisper small.en (about 470 MB); Parakeet gives better word times';
export const whisperFix = (v) => `${parakeetFix(v)}; or, after a yes to the whisper download, run the step again with --yes-download`;

// What can transcribe here, without downloading anything: the CLI's version (null when it is not downloaded yet) and
// which speech models are installed.
export function hyperframesStatus() {
  const o = { timeout: 60000 };
  let cli = null;
  try { cli = String(hf(['--version'], o, { download: false })).trim().split('\n').pop() || null; } catch { return { cli: null, parakeet: false, whisper: false }; }
  let models = [];
  try { models = JSON.parse(String(hf(['models', 'list', '--json'], o, { download: false }))).models || []; } catch { /* an older CLI */ }
  const has = (engine) => models.some((m) => m.engine === engine && m.installed);
  if (has('parakeet')) parakeetYes = true;
  return { cli, parakeet: has('parakeet'), whisper: has('whisper') };
}

// Every download is asked first. Without yesDownload (a script's --yes-download, passed once the user said yes) it
// downloads nothing: a missing CLI or a missing speech model stops it with a DownloadNeeded error (exit NEEDS_DOWNLOAD).
export const NEEDS_DOWNLOAD = 3;
export class DownloadNeeded extends Error {
  constructor(what, size, fix) {
    super(`${what} is not downloaded yet (${size}). Ask the user first; after a yes, run this again with --yes-download${fix ? `, or run: ${fix}` : ''}`);
    this.code = 'NEEDS_DOWNLOAD';
    this.exitCode = NEEDS_DOWNLOAD;
  }
}
// What a transcribe here would download first, or null. status is hyperframesStatus().
export function transcribeDownloads(status, platform = process.platform) {
  if (!status.cli) return new DownloadNeeded('The HyperFrames CLI', 'about 30 MB', hyperframesFix());
  if (platform !== 'win32' && !status.parakeet && !status.whisper) return new DownloadNeeded('A speech model (whisper small.en)', 'about 470 MB', parakeetFix());
  return null;
}
let checked = null;
// 16 kHz mono first: what both of HyperFrames' engines want, and a much smaller file.
export function transcribe(file, { tmpDir, yesDownload = false } = {}) {
  const win = process.platform === 'win32';
  if (!yesDownload && !checked) {
    checked = hyperframesStatus();
    const need = transcribeDownloads(checked);
    if (need) { checked = null; throw need; }
  }
  if (win && !parakeetInstalled()) throw new Error(`transcribe needs HyperFrames' Parakeet model on Windows: ${parakeetFix()}`);
  if (tmpDir) fs.mkdirSync(tmpDir, { recursive: true });
  const dir = fs.mkdtempSync(path.join(tmpDir || os.tmpdir(), 'dv-words-'));
  try {
    run('ffmpeg', ['-y', '-loglevel', 'error', '-i', file, '-vn', '-ac', '1', '-ar', '16000', path.join(dir, 'a.wav')]);
    const out = String(hf(['transcribe', 'a.wav', '--json', '-d', '.', ...(win ? ['--engine', 'parakeet'] : [])], { cwd: dir }, { download: yesDownload }) || '');
    const done = out.split('\n').filter((l) => l.startsWith('{"ok"')).map((l) => JSON.parse(l)).pop();
    transcribe.last = done ? { engine: done.engine, model: done.model } : {};
    const words = readJson(path.join(dir, 'transcript.json'));
    return words.map((w) => ({ text: w.text, start: w.start, end: w.end }));
  } catch (e) {
    if (e instanceof DownloadNeeded) throw e;
    throw new Error(`transcribe failed (${String(e.stderr || e.message).split('\n').slice(-3).join(' ')}); check HyperFrames' transcribe works`);
  } finally { fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5 }); }
}
