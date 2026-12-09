// ffmpeg and file helpers for edit-video: probing, progress, the encoder test, free space, the work folder and its
// manifest. Every other script imports this.
import './tool-path.mjs'; // Windows: find tools installed a moment ago
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync, spawn } from 'node:child_process';

export const WIN = process.platform === 'win32';
export const VIDEO_EXT = /\.(mp4|mov|m4v|mkv|webm|avi|wmv|mts|m2ts|ts|flv|mpg|mpeg)$/i;
const run = (cmd, args, o = {}) => execFileSync(cmd, args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: 1 << 26, ...o });

// --- Arguments: --name value flags, the rest positional ---
export function args(argv = process.argv.slice(2)) {
  const flags = {}; const rest = [];
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a.startsWith('--')) { const [k, v] = a.slice(2).split('='); if (v !== undefined) flags[k] = v; else if (argv[i + 1] !== undefined && !argv[i + 1].startsWith('--')) flags[k] = argv[++i]; else flags[k] = true; } else rest.push(a);
  }
  return { flags, rest };
}
// PowerShell passes a leading ~ through as it is.
export const resolveHome = (p) => path.resolve(String(p).replace(/^~(?=$|[\\/])/, os.homedir()));

// --- The work folder and its manifest ---
// The work folder holds everything this skill writes: audio, words, the edit list, temp files and the outputs. Never
// the originals. Default: VideoWork/<name> in the user's home (%USERPROFILE%\VideoWork on Windows).
export function defaultWorkRoot() { return path.join(os.homedir(), 'VideoWork'); }
export function workDir(flags) {
  const dir = resolveHome(flags.work || process.cwd());
  if (!fs.existsSync(path.join(dir, 'manifest.json'))) throw new Error(`no manifest.json in ${dir}: run preflight.mjs first, then pass --work "<work folder>"`);
  return dir;
}
// Whether p is inside dir (not dir itself), after following links where they exist.
const real = (p) => { const full = path.resolve(p); try { return fs.realpathSync.native(full); } catch { const up = path.dirname(full); return up === full ? full : path.join(real(up), path.basename(full)); } };
export function isInside(dir, p) { const r = path.relative(real(dir), real(p)); return Boolean(r) && !r.startsWith('..') && !path.isAbsolute(r); }
export const samePath = (a, b) => { const x = real(a); const y = real(b); return WIN ? x.toLowerCase() === y.toLowerCase() : x === y; };
// A path to write inside the work folder; anything that would land outside it is refused.
export function workPath(work, ...parts) {
  const p = path.resolve(work, ...parts);
  if (!isInside(work, p)) throw new Error(`refusing to write ${p}: it is outside the work folder ${work}`);
  return p;
}
// JSON reads (a BOM or UTF-16 from Windows PowerShell 5.1 is fine), and writes that never leave half a file.
import { readJson, writeAtomic } from './read-json.mjs';
export { parseJson, readJson, renameRetry, writeAtomic, writeJson } from './read-json.mjs';
// Source ids name files and folders (audio/<id>.wav, words/<id>/), so only preflight's own ids are accepted.
export const SOURCE_ID = /^s\d+$/;
export function loadManifest(work) {
  const m = readJson(path.join(work, 'manifest.json'));
  if (!Array.isArray(m.sources)) throw new Error(`${path.join(work, 'manifest.json')} has no "sources": run preflight.mjs again`);
  const bad = m.sources.filter((s) => !SOURCE_ID.test(String(s.id)));
  if (bad.length) throw new Error(`manifest.json has source ids that preflight never writes (${bad.map((s) => JSON.stringify(s.id)).join(', ')}): run preflight.mjs again`);
  return m;
}
export const saveManifest = (work, m) => writeAtomic(path.join(work, 'manifest.json'), JSON.stringify(m, null, 1) + '\n');

// --- One step at a time in a work folder ---
// preflight, words and render take <work>/.lock (the step and its process id) while they run, so two runs never
// write the same work folder at once. A lock whose process has ended is cleared.
export const LOCK = '.lock';
export function pidAlive(pid) { try { process.kill(pid, 0); return true; } catch (e) { return e.code === 'EPERM'; } }
// Who holds the lock now: { pid, step, at }, or null when it is free (or its process has ended).
export function lockHolder(work, { alive = pidAlive, now = Date.now() } = {}) {
  const file = path.join(work, LOCK);
  let st;
  try { st = fs.statSync(file); } catch { return null; }
  const held = readJson(file, {});
  // just made, not written yet: someone is starting
  if (!held.pid) return now - st.mtimeMs < 5000 ? { pid: null, step: 'starting', at: new Date(st.mtimeMs).toISOString() } : null;
  return held.pid === process.pid || alive(held.pid) ? held : null;
}
export const inUse = (work, h) => `${work} is in use by another run (${h.step}${h.pid ? `, process ${h.pid}` : ''}, since ${h.at}). Wait for it to end, then run this again. Two runs must not share one work folder.`;
// Takes the lock for this process, or throws when a live run holds it. Returns release(); it is also released at exit.
export function lockWork(work, step, { alive = pidAlive } = {}) {
  const file = path.join(work, LOCK);
  const release = () => { if (readJson(file, {}).pid === process.pid) fs.rmSync(file, { force: true }); };
  for (let i = 0; i < 3; i++) {
    try {
      fs.writeFileSync(file, JSON.stringify({ pid: process.pid, step, at: new Date().toISOString() }) + '\n', { flag: 'wx' });
      process.once('exit', release);
      return release;
    } catch (e) {
      if (e.code !== 'EEXIST') throw e;
      const h = lockHolder(work, { alive });
      if (h?.pid === process.pid) return release;
      if (h) throw new Error(inUse(work, h));
      fs.rmSync(file, { force: true }); // left by a run that ended
    }
  }
  throw new Error(`could not take ${file}: another run keeps taking it`);
}
export const source = (m, id) => { const s = m.sources.find((x) => x.id === id); if (!s) throw new Error(`no source "${id}" (the manifest has ${m.sources.map((x) => x.id).join(', ')})`); return s; };

// --- Probing ---
const ratio = (r) => { const [a, b] = String(r || '0/1').split('/').map(Number); return b ? a / b : 0; };
export function probe(file) {
  const j = JSON.parse(run('ffprobe', ['-v', 'error', '-show_entries', 'format=duration,size,format_name:stream=index,codec_type,codec_name,width,height,r_frame_rate,avg_frame_rate,channels,sample_rate', '-of', 'json', file]));
  const v = j.streams.find((s) => s.codec_type === 'video'); const a = j.streams.find((s) => s.codec_type === 'audio');
  const rf = v ? ratio(v.r_frame_rate) : 0; const af = v ? ratio(v.avg_frame_rate) : 0;
  return {
    duration: Number(j.format.duration) || 0, size: Number(j.format.size) || fs.statSync(file).size, container: j.format.format_name,
    video: v ? { codec: v.codec_name, width: v.width, height: v.height, fps: +(af || rf).toFixed(3), vfr: Boolean(rf && af && Math.abs(rf - af) / rf > 0.01) } : null,
    audio: a ? { codec: a.codec_name, channels: a.channels, rate: Number(a.sample_rate) } : null,
  };
}
let filterSet; let encoderSet;
export function hasFilter(name) { filterSet ??= new Set([...run('ffmpeg', ['-hide_banner', '-filters']).matchAll(/^\s*[.A-Z|]{2,3}\s+(\w+)\s/gm)].map((m) => m[1])); return filterSet.has(name); }
function hasEncoder(name) { encoderSet ??= new Set([...run('ffmpeg', ['-hide_banner', '-encoders']).matchAll(/^\s*[VAS][.\w]{5}\s+(\S+)/gm)].map((m) => m[1])); return encoderSet.has(name); }

// --- Running ffmpeg with progress ---
// Resolves when ffmpeg exits 0. total (seconds of output) turns -progress into a 0-1 fraction for onProgress.
export function ffmpeg(argv, { cwd, total, onProgress } = {}) {
  return new Promise((resolve, reject) => {
    const p = spawn('ffmpeg', ['-hide_banner', '-nostdin', '-y', '-loglevel', 'error', '-progress', 'pipe:1', '-nostats', ...argv], { cwd, stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true });
    let err = ''; let buf = '';
    p.stderr.on('data', (d) => { err = (err + d).slice(-4000); });
    p.stdout.on('data', (d) => {
      buf += d; const lines = buf.split('\n'); buf = lines.pop();
      for (const l of lines) { const m = l.match(/^out_time_(?:us|ms)=(\d+)/); if (m && total && onProgress) onProgress(Math.min(1, Number(m[1]) / 1e6 / total)); }
    });
    p.on('error', reject);
    p.on('close', (code) => (code === 0 ? resolve() : reject(new Error(`ffmpeg failed (${code}): ${err.trim().split('\n').slice(-3).join(' | ')}`))));
  });
}
// One progress line at most every few seconds, with the time left, on stderr (stdout is kept for results).
export function progress(label) {
  const t0 = Date.now(); let last = 0; let ended = false;
  return (frac, extra = '') => {
    const now = Date.now();
    if (ended || (frac < 1 && now - last < 4000)) return;
    last = now; ended = frac >= 1;
    const spent = (now - t0) / 1000; const left = frac > 0.02 ? (spent / frac) * (1 - frac) : null;
    console.error(`${label}: ${Math.round(frac * 100)}%${extra ? ` ${extra}` : ''}${left >= 1 && frac < 1 ? `, about ${left > 90 ? `${Math.round(left / 60)} min` : `${Math.round(left)} s`} left` : ''}`);
  };
}

// --- The encoder: hardware when one works here, else libx264 ---
// Each candidate encodes 1 s of test picture first: a listed hardware encoder often has no driver or device behind it.
export function encoderCandidates(platform = process.platform) {
  if (platform === 'win32') return ['h264_nvenc', 'h264_qsv', 'h264_amf', 'libx264'];
  if (platform === 'darwin') return ['h264_videotoolbox', 'libx264'];
  return ['h264_nvenc', 'h264_qsv', 'libx264'];
}
// Settings for a clean training video: a bitrate by height for hardware encoders, CRF 20 for libx264.
export const mbpsFor = (height) => (height <= 480 ? 2.5 : height <= 720 ? 5 : height <= 1080 ? 8 : height <= 1440 ? 14 : 30);
// mbps sets the hardware bitrate (render.mjs --captioned aims lower, at the video's own rate).
export function encoderArgs(name, height, fps, mbps = mbpsFor(height)) {
  const rate = [`-b:v`, `${mbps}M`, '-maxrate', `${mbps * 1.5}M`, '-bufsize', `${mbps * 2}M`];
  const g = ['-g', String(Math.round(fps * 2))];
  if (name === 'libx264') return ['-c:v', 'libx264', '-preset', 'medium', '-crf', '20', '-pix_fmt', 'yuv420p', ...g];
  if (name === 'h264_videotoolbox') return ['-c:v', name, ...rate, '-pix_fmt', 'yuv420p', '-allow_sw', '0', ...g];
  if (name === 'h264_nvenc') return ['-c:v', name, '-preset', 'p5', ...rate, '-pix_fmt', 'yuv420p', ...g];
  if (name === 'h264_qsv') return ['-c:v', name, '-preset', 'medium', ...rate, '-pix_fmt', 'nv12', ...g];
  if (name === 'h264_amf') return ['-c:v', name, '-quality', 'balanced', '-rc', 'vbr_peak', ...rate, '-pix_fmt', 'nv12', ...g];
  throw new Error(`unknown encoder ${name}`);
}
export function pickEncoder({ height = 1080, fps = 30, want = process.env.EDIT_VIDEO_ENCODER } = {}) {
  const tried = [];
  for (const name of want ? [want] : encoderCandidates()) {
    if (!hasEncoder(name)) { tried.push(`${name}: not in this ffmpeg`); continue; }
    try {
      run('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-f', 'lavfi', '-i', `testsrc2=s=1280x720:r=${fps}:d=1`, ...encoderArgs(name, height, fps), '-f', 'null', '-'], { timeout: 60000 });
      return { name, args: encoderArgs(name, height, fps), tried };
    } catch (e) {
      const lines = String(e.stderr || e.message).trim().split('\n');
      // the line that says why (no driver, no device), not ffmpeg's closing summary
      const why = lines.find((l) => /cannot|could not|failed|error|not (?:found|supported|available)|no (?:device|capable)/i.test(l) && !/Nothing was written/.test(l)) || lines.pop();
      tried.push(`${name}: ${why.replace(/^\[[^\]]*\]\s*/, '').slice(0, 120)}`);
    }
  }
  throw new Error(`no H.264 encoder works here (${tried.join('; ')}): the ffmpeg build needs libx264`);
}

// --- Disk ---
export function freeBytes(dir) {
  let d = path.resolve(dir);
  while (!fs.existsSync(d) && path.dirname(d) !== d) d = path.dirname(d);
  try { const s = fs.statfsSync(d); return s.bavail * s.bsize; } catch { return null; }
}
export const gb = (n) => `${(n / 1e9).toFixed(n < 1e10 ? 1 : 0)} GB`;

// --- A font for title cards (drawtext) ---
export function fontFile() {
  const list = WIN ? [path.join(process.env.WINDIR || 'C:\\Windows', 'Fonts', 'segoeui.ttf'), path.join(process.env.WINDIR || 'C:\\Windows', 'Fonts', 'arial.ttf')]
    : process.platform === 'darwin' ? ['/System/Library/Fonts/Supplemental/Arial.ttf', '/Library/Fonts/Arial.ttf', '/System/Library/Fonts/Helvetica.ttc']
      : ['/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf', '/usr/share/fonts/dejavu/DejaVuSans.ttf', '/usr/share/fonts/TTF/DejaVuSans.ttf', '/usr/share/fonts/truetype/liberation/LiberationSans-Regular.ttf'];
  const hit = list.find((f) => fs.existsSync(f));
  if (hit) return hit;
  try { const f = run('fc-match', ['-f', '%{file}', 'sans']).trim(); if (f && fs.existsSync(f)) return f; } catch { /* no fontconfig */ }
  return null;
}
