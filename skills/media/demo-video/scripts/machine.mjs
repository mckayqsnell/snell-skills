// Synced from shared/media/scripts/machine.mjs by pnpm run shared: edit it there.
// What this computer can do, and the frame rate to suggest. Rough rules, from real runs (references/timing.md).
//   node <skill>/scripts/machine.mjs                    the report
//   node <skill>/scripts/machine.mjs --source-fps 60    edit-video: what to suggest for footage at this frame rate
//   add --json for JSON
// It reads the CPU, RAM and OS, and tries a 0.1 s test encode with each hardware H.264 encoder ffmpeg lists
// (a listed encoder can still fail to load, for example NVENC on a VM with no GPU). It installs nothing.
import './tool-path.mjs'; // Windows: find tools installed a moment ago
import fs from 'node:fs';
import os from 'node:os';
import { execFileSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';

// The thresholds, in one place. A "strong" machine renders 60 fps in a fair time; others get 30 fps.
export const STRONG = { cores: 8, ramGb: 16 };

const run = (cmd, args, timeout = 20000) => {
  try { return execFileSync(cmd, args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], timeout }); } catch { return null; }
};

// Pure: the frame rate to suggest. sourceFps (edit-video): keep the footage's own rate, at most 60, unless it is
// above 30 and the machine is weak.
export function recommendFps({ cores, ramGb, sourceFps } = {}) {
  const strong = cores >= STRONG.cores && ramGb >= STRONG.ramGb;
  const why = strong ? `${cores} cores and ${ramGb} GB RAM is a strong machine` : `${cores} cores and ${ramGb} GB RAM is a light machine for rendering`;
  if (sourceFps) {
    const src = Math.round(sourceFps);
    if (src > 60 && strong) return { fps: 60, strong, why: `${why}; the footage is ${src} fps, and edit-video keeps at most 60 fps` };
    if (sourceFps <= 30 || strong) return { fps: src, strong, why: `${why}; keep the footage's own ${src} fps` };
    return { fps: 30, strong, why: `${why}; the footage is ${src} fps, and 30 fps renders about twice as fast here` };
  }
  return { fps: strong ? 60 : 30, strong, why };
}

// VAAPI (Linux) is left out: it needs a device and frames uploaded to it, so this plain probe always failed, and the
// render does not use it.
const HW = { darwin: ['h264_videotoolbox'], win32: ['h264_nvenc', 'h264_qsv', 'h264_amf'], linux: ['h264_nvenc', 'h264_qsv'] };

// Hardware H.264 encoders ffmpeg lists, and whether a tiny test encode works with each.
export function hardwareEncoders(platform = process.platform) {
  const list = run('ffmpeg', ['-hide_banner', '-encoders']);
  if (list === null) return { ffmpeg: false, encoders: [] };
  const names = (HW[platform] || []).filter((n) => new RegExp(`\\b${n}\\b`).test(list));
  const encoders = names.map((name) => ({
    name,
    works: run('ffmpeg', ['-hide_banner', '-v', 'error', '-f', 'lavfi', '-i', 'color=c=black:s=256x256:d=0.1', '-c:v', name, '-f', 'null', '-'], 15000) !== null,
  }));
  return { ffmpeg: true, encoders };
}

export function machineInfo() {
  const platform = process.platform;
  const cores = typeof os.availableParallelism === 'function' ? os.availableParallelism() : os.cpus().length;
  const ramGb = Math.round(os.totalmem() / 2 ** 30);
  const cpu = (os.cpus()[0]?.model || 'unknown CPU').replace(/\s+/g, ' ').trim();
  // Apple Silicon, even when Node itself runs under Rosetta.
  const appleSilicon = platform === 'darwin' && (os.arch() === 'arm64' || run('sysctl', ['-n', 'sysctl.proc_translated'])?.trim() === '1');
  const osName = platform === 'darwin' ? `macOS ${run('sw_vers', ['-productVersion'])?.trim() || os.release()}`
    : platform === 'win32' ? `Windows ${os.release()}` : `Linux ${os.release()}`;
  return { os: osName, platform, arch: os.arch(), cpu, cores, ramGb, appleSilicon };
}

if (process.argv[1] && import.meta.url === pathToFileURL(fs.realpathSync(process.argv[1])).href) {
  const i = process.argv.indexOf('--source-fps');
  const sourceFps = i > 0 ? Number(process.argv[i + 1]) || undefined : undefined;
  const m = machineInfo();
  const hw = hardwareEncoders(m.platform);
  const rec = recommendFps({ ...m, sourceFps });
  if (process.argv.includes('--json')) { console.log(JSON.stringify({ ...m, ...hw, recommend: rec }, null, 1)); } else {
    console.log(`machine: ${m.os}, ${m.cpu}, ${m.cores} cores, ${m.ramGb} GB RAM, Apple Silicon: ${m.appleSilicon ? 'yes' : 'no'}`);
    const enc = !hw.ffmpeg ? 'unknown (ffmpeg not found)'
      : hw.encoders.length ? hw.encoders.map((e) => `${e.name} ${e.works ? 'works' : 'listed but fails to load'}`).join(', ') : 'none listed (software x264 only)';
    console.log(`hardware encoder: ${enc}`);
    console.log(`suggest: ${rec.fps} fps (${rec.why}). ${rec.strong ? '60 fps takes about 1.4 times the render time of 30 here' : '60 fps takes about twice the render time of 30 here'}.`);
  }
}
