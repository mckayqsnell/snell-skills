// The final render, only after a critic review (references/critics.md):
//   node <workspace>/recorder/final.mjs [renders/<app>-demo.mp4] [--fps 60] [--bitrate 14M]
//   node <workspace>/recorder/final.mjs ... --skip-review "<why>"   only when the user said to skip it
//   node <workspace>/recorder/final.mjs ... --yes-download   only after the user said yes to downloading HyperFrames
// It works on the workspace it lives in and refuses to render until REVIEW.md there has a critic round
// ("## Round 1") with every P0 and P1 marked fixed or told (told to the user). Never skip the review to save time
// or usage: the critics catch what the edit misses (a zoom that crops the list, a caption over the value).
// Then it runs HyperFrames' render with the job's version (demo-video.json), at 60 fps and 14 Mb/s
// (tools/hyperframes.md "Check, render, preview").
import './tool-path.mjs'; // Windows: find tools installed a moment ago
import fs from 'node:fs';
import path from 'node:path';
import { readJson } from './read-json.mjs';
import { spawnSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { hf, hfCommand, pinHyperframes, NO_TELEMETRY, DownloadNeeded, NEEDS_DOWNLOAD } from './transcribe.mjs';

// What REVIEW.md says: the critic rounds, and each P0 or P1 note not yet marked fixed or told.
// A note is a list line that starts with P0 or P1 ("- P1", "- **P0**", "1. P0"). Only "fixed" or "told" at the end
// of the line closes it: "not fixed to the value" in the middle does not.
export const NOTE = /^\s*(?:[-*]|\d+\.)\s*\**P[01]\b/;
export const CLOSED = /\b(fixed|told)\W*$/i;
export function reviewStatus(text) {
  const lines = String(text || '').split(/\r?\n/);
  const rounds = lines.filter((l) => /^#{2,3}\s*round\s*\d+/i.test(l)).length;
  const open = lines.filter((l) => NOTE.test(l) && !CLOSED.test(l)).map((l) => l.trim());
  return { rounds, open, ok: rounds > 0 && open.length === 0 };
}

// Why the final may not render yet, or null when it may.
export function gate(status, skip) {
  if (skip) return null;
  if (!status.rounds) return 'no critic round in REVIEW.md yet. Run the critics on a review render first (references/critics.md), write "## Round 1" with their notes, then render the final';
  if (status.open.length) return `REVIEW.md has P0 or P1 notes not marked fixed or told:\n  ${status.open.join('\n  ')}\nFix each one, or tell the user, then end the line with "fixed" or "told"`;
  return null;
}

export function parseArgs(argv) {
  const o = { out: null, fps: '60', bitrate: '14M', skip: null, yesDownload: false };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    const value = () => { const v = argv[++i]; if (v === undefined || v.startsWith('--')) throw new Error(`${a} needs a value`); return v; };
    if (a === '--fps') o.fps = value();
    else if (a === '--bitrate') o.bitrate = value();
    else if (a === '--skip-review') o.skip = value();
    else if (a === '--yes-download') o.yesDownload = true;
    else if (a.startsWith('--')) throw new Error(`unknown option: ${a}`);
    else o.out = a;
  }
  return o;
}

function main() {
  const ROOT = fs.realpathSync(path.join(path.dirname(fileURLToPath(import.meta.url)), '..'));
  if (!fs.existsSync(path.join(ROOT, 'demo-video.json'))) { console.error(`final: ${ROOT} has no demo-video.json, so it isn't a demo workspace`); process.exit(1); }
  let o;
  try { o = parseArgs(process.argv.slice(2)); } catch (e) { console.error(`final: ${e.message}`); process.exit(1); }
  const review = path.join(ROOT, 'REVIEW.md');
  const why = gate(reviewStatus(fs.existsSync(review) ? fs.readFileSync(review, 'utf8') : ''), o.skip);
  if (why) { console.error(`final: refusing to render: ${why}`); process.exit(2); }
  if (o.skip) console.error(`final: rendering without a critic review (${o.skip}). Tell the user in the hand-over.`);
  const cfgFile = path.join(ROOT, 'demo-video.json');
  const cfg = readJson(cfgFile);
  // One version for the whole job: an older workspace with none gets the newest now, saved so later runs match.
  const v = pinHyperframes(cfg.hyperframes);
  if (v && cfg.hyperframes !== v) { cfg.hyperframes = v; fs.writeFileSync(cfgFile, JSON.stringify(cfg, null, 1) + '\n'); }
  // Without --yes-download it never downloads (npx --no): a version not downloaded yet stops with the same note as
  // the other scripts.
  if (!o.yesDownload) {
    try { hf(['--version'], { timeout: 60000 }, { download: false }); } catch (e) {
      console.error(`final: ${e instanceof DownloadNeeded ? e.message : `HyperFrames would not start (${String(e.stderr || e.message).trim().split('\n').filter((l) => !/complete log/.test(l)).pop()})`}`);
      process.exit(e instanceof DownloadNeeded ? NEEDS_DOWNLOAD : 1);
    }
  }
  const out = o.out || path.join('renders', `${String(cfg.app ? path.basename(cfg.app) : path.basename(ROOT)).replace(/-demo-video$/, '')}-demo.mp4`);
  const [cmd, list] = hfCommand(['render', '--fps', o.fps, '--video-bitrate', o.bitrate, '-o', out], { download: o.yesDownload });
  const r = spawnSync(cmd, list, { cwd: ROOT, stdio: 'inherit', env: { ...process.env, ...NO_TELEMETRY }, windowsHide: true });
  if (r.status !== 0) { console.error(`final: the render failed (${r.status ?? r.error?.message})`); process.exit(1); }
  console.log(path.resolve(ROOT, out));
}

if (process.argv[1] && import.meta.url === pathToFileURL(fs.realpathSync(process.argv[1])).href) main();
