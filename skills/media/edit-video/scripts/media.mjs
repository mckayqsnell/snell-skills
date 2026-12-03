// ffmpeg and file helpers for edit-video: probing, progress, the encoder test, free space, cloud folders, the work
// folder's manifest. Every other script imports this.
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
// the originals. Default: C:\VideoWork\<name> on Windows, ~/VideoWork/<name> elsewhere.
export function defaultWorkRoot() { return WIN ? 'C:\\VideoWork' : path.join(os.homedir(), 'VideoWork'); }
export function workDir(flags) {
  const dir = resolveHome(flags.work || process.cwd());
  if (!fs.existsSync(path.join(dir, 'manifest.json'))) throw new Error(`no manifest.json in ${dir}: run preflight.mjs first, then pass --work "<work folder>"`);
  return dir;
}
export function readJson(file, fallback) { try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch (e) { if (fallback !== undefined) return fallback; throw new Error(`cannot read ${file}: ${e.message}`); } }
// Written to a temp file and renamed, so a crash or a closed laptop never leaves half a file.
export function writeAtomic(file, text) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.part`;
  fs.writeFileSync(tmp, text);
  // Windows: a virus scanner or sync app may hold the file a moment, so try again a few times.
  for (let i = 0; ; i++) { try { fs.renameSync(tmp, file); return; } catch (e) { if (i > 5 || !WIN) throw e; Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 250); } }
}
export const loadManifest = (work) => readJson(path.join(work, 'manifest.json'));
export const saveManifest = (work, m) => writeAtomic(path.join(work, 'manifest.json'), JSON.stringify(m, null, 1) + '\n');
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
export function hasEncoder(name) { encoderSet ??= new Set([...run('ffmpeg', ['-hide_banner', '-encoders']).matchAll(/^\s*[VAS][.\w]{5}\s+(\S+)/gm)].map((m) => m[1])); return encoderSet.has(name); }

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
export function encoderArgs(name, height, fps) {
  const mbps = mbpsFor(height);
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

// --- Disk and cloud folders ---
export function freeBytes(dir) {
  let d = path.resolve(dir);
  while (!fs.existsSync(d) && path.dirname(d) !== d) d = path.dirname(d);
  try { const s = fs.statfsSync(d); return s.bavail * s.bsize; } catch { return null; }
}
export const gb = (n) => `${(n / 1e9).toFixed(n < 1e10 ? 1 : 0)} GB`;
// A folder a sync app owns: OneDrive (and the folders Windows backs up to it), iCloud, Dropbox, Google Drive.
export function cloudFolder(p, env = process.env) {
  const full = path.resolve(p);
  const inside = (dir) => { const r = path.relative(dir, full); return r && !r.startsWith('..') && !path.isAbsolute(r); };
  const od = [env.OneDrive, env.OneDriveConsumer, env.OneDriveCommercial].filter(Boolean).find(inside);
  if (od) return 'OneDrive';
  const parts = full.split(/[\\/]/);
  if (parts.some((x) => /^OneDrive( - .+)?$/i.test(x) || /^OneDrive-/i.test(x))) return 'OneDrive';
  if (/[\\/]Library[\\/]Mobile Documents[\\/]/.test(full) || parts.includes('iCloudDrive')) return 'iCloud';
  if (parts.some((x) => /^Dropbox( \(.+\))?$/i.test(x))) return 'Dropbox';
  if (parts.some((x) => /^(Google Drive|GoogleDrive-.+|My Drive)$/i.test(x))) return 'Google Drive';
  if (/[\\/]Library[\\/]CloudStorage[\\/]/.test(full)) return 'a cloud folder';
  return null;
}
// Windows: whether a OneDrive file is only a placeholder in the cloud (reading it downloads it first).
export function cloudOnly(file) {
  if (!WIN) return null;
  try {
    const out = run('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', '[int](Get-Item -LiteralPath $env:EV_FILE -Force).Attributes'], { env: { ...process.env, EV_FILE: file }, timeout: 20000 });
    const attr = Number(out.trim());
    return Boolean(attr & 0x1000 || attr & 0x40000 || attr & 0x400000); // offline, recall on open, recall on data access
  } catch { return null; }
}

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
