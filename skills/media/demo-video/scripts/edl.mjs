// Cuts a talking demo (a screen recording with the user's own voice, and maybe their face) from one or more takes.
// Run from the video workspace, after cutplan.mjs transcribe:
//   node recorder/edl.mjs [cut/edl.json] [--check]
// cut/edl.json:
//   { "out": "talk", "keep": [
//       { "take": "t1", "from": 12.4, "to": 31.9, "label": "Build a pipeline" },
//       { "take": "t1", "from": 40.0, "to": 70.0, "speed": 4 },          // a wait, sped up and muted
//       { "take": "t2", "from": 3.1, "to": 9.8, "mute": true } ] }      // optional fields: speed, label, mute, exact
//   mute: silent (a lead-in under the title card, a tail under the dissolve to the end card); not snapped.
//   exact: keep the edges as written (after you measured them); still flagged if an edge lands in sound.
//   Takes are raw/<take>.mp4|.mov|.mkv; their words are raw/<take>.words.json. A separate webcam file for a take is
//   raw/<take>.cam.mp4 (OBS Source Record, Cap's camera.mp4): it is cut the same way into assets/clips/<out>-cam.mp4.
// Spoken pieces snap to word edges: a cut never lands inside a word, gets 50 ms before and 80 ms after (never into
// the next word), and a 30 ms fade at every join. A piece that starts or ends inside a phrase (not a sentence end
// and less than 0.4 s of pause) is flagged, because a splice there is what viewers hear. --check prints the snapped plan and changes nothing.
// Writes assets/clips/<out>.mp4 (video and cleaned voice), assets/data/<out>.js (segments, words remapped to the
// cut) and assets/data/<out>.json (segments, for srctime.mjs).
import './tool-path.mjs'; // Windows: find tools installed a moment ago
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { snap, audioQuiet } from './snap.mjs';

export { snap, safeJoin, sentenceEnd, quietest, audioQuiet } from './snap.mjs';

const ROOT = process.cwd();
const FADE = 0.03;

// Snapping to word edges and quiet spots lives in snap.mjs (shared with edit-video); re-exported for the tests.
// Lay the pieces end to end: each one's start in the cut, and the cut length.
export function layout(pieces) {
  let at = 0;
  const segs = pieces.map((p) => { const s = { ...p, speed: p.speed || 1, at: +at.toFixed(3) }; at += (p.to - p.from) / s.speed; return s; });
  return { segments: segs, duration: +at.toFixed(3) };
}
// Words that survive, at their times in the cut.
export function remapWords(segments, wordsByTake) {
  const out = [];
  for (const s of segments) {
    if (s.speed !== 1) continue;
    for (const w of wordsByTake[s.take] || []) {
      if (w.start >= s.from && w.end <= s.to + 1e-6) out.push({ text: w.text, start: +(s.at + w.start - s.from).toFixed(3), end: +(s.at + w.end - s.from).toFixed(3), take: s.take });
    }
  }
  return out;
}

// --- Files ---
export function takeFile(take, root = ROOT) {
  for (const ext of ['.mp4', '.mov', '.mkv', '.webm']) { const f = path.join(root, 'raw', `${take}${ext}`); if (fs.existsSync(f)) return f; }
  return null;
}
const probe = (f) => JSON.parse(execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'stream=codec_type,width,height,r_frame_rate:format=duration', '-of', 'json', f], { encoding: 'utf8' }));
// ffmpeg with the filter graph in a file (a long cut is too long for one command line): ffmpeg 7+ reads it with
// -/filter_complex, older ones with -filter_complex_script. Shared with sfx.mjs.
export function ffGraph(inputs, graph, tail, scratch) {
  const gf = path.join(scratch, `.edl-${process.pid}.filter`);
  fs.writeFileSync(gf, graph);
  const args = ['-y', '-loglevel', 'error', ...inputs.flatMap((f) => ['-i', f])];
  try {
    try { execFileSync('ffmpeg', [...args, '-/filter_complex', gf, ...tail], { stdio: ['ignore', 'ignore', 'pipe'] }); }
    catch (e) {
      if (!/Unrecognized option|Option not found/.test(String(e.stderr))) throw new Error(String(e.stderr).trim().split('\n').slice(-3).join(' | '));
      execFileSync('ffmpeg', [...args, '-filter_complex_script', gf, ...tail]);
    }
  } finally { fs.rmSync(gf, { force: true }); }
}

function main() {
  const file = path.resolve(ROOT, process.argv[2] && !process.argv[2].startsWith('--') ? process.argv[2] : 'cut/edl.json');
  const plan = JSON.parse(fs.readFileSync(file, 'utf8'));
  const out = plan.out || 'talk';
  const takes = [...new Set(plan.keep.map((k) => k.take))];
  const words = {}; const src = {};
  for (const t of takes) {
    src[t] = takeFile(t);
    if (!src[t]) throw new Error(`no raw/${t}.mp4 (or .mov, .mkv, .webm)`);
    const wf = path.join(ROOT, 'raw', `${t}.words.json`);
    words[t] = fs.existsSync(wf) ? JSON.parse(fs.readFileSync(wf, 'utf8')) : null;
    if (!words[t]) console.warn(`no raw/${t}.words.json: ${t} is cut exactly where edl.json says (run cutplan.mjs transcribe)`);
  }
  const snapped = plan.keep.map((k) => snap(k, words[k.take], words[k.take] ? audioQuiet(src[k.take]) : null));
  const { segments, duration } = layout(snapped.map(({ notes, first, last, ...k }) => k));
  const report = snapped.map((k, n) => ({ n: n + 1, take: k.take, from: k.from, to: k.to, speed: k.speed || 1, at: segments[n].at, ...(k.first ? { says: `${k.first} … ${k.last}` } : {}), ...(k.notes.length ? { notes: k.notes } : {}) }));
  if (process.argv.includes('--check')) { console.log(JSON.stringify({ duration, pieces: report }, null, 1)); return; }

  const first = probe(src[takes[0]]);
  const v = first.streams.find((s) => s.codec_type === 'video');
  const [fn, fd] = v.r_frame_rate.split('/').map(Number);
  const fps = plan.fps || Math.min(60, Math.round(fn / (fd || 1)));
  const W = v.width & ~1; const H = v.height & ~1; // libx264 needs even sizes
  const inputs = takes.map((t) => src[t]);
  const vid = (n, s) => `[${takes.indexOf(s.take)}:v]trim=start=${s.from}:end=${s.to},setpts=(PTS-STARTPTS)/${s.speed},fps=${fps},scale=${W}:${H}:force_original_aspect_ratio=decrease,pad=${W}:${H}:(ow-iw)/2:(oh-ih)/2,setsar=1[v${n}]`;
  const aud = (n, s) => {
    const len = (s.to - s.from) / s.speed;
    if (s.speed !== 1 || s.mute) return `anullsrc=r=48000:cl=stereo,atrim=duration=${len.toFixed(4)}[a${n}]`;
    const fade = s.fade ?? FADE;
    return `[${takes.indexOf(s.take)}:a]atrim=start=${s.from}:end=${s.to},asetpts=PTS-STARTPTS,aresample=48000,aformat=channel_layouts=stereo,afade=t=in:d=${fade},afade=t=out:st=${Math.max(0, len - fade).toFixed(4)}:d=${fade}[a${n}]`;
  };
  // voice cleanup: cut the rumble under 80 Hz and the steady hiss; loudness is set once, at the master
  const clean = plan.clean === false ? 'anull' : 'highpass=f=80,afftdn=nf=-25';
  const parts = segments.map((s, n) => `${vid(n, s)};${aud(n, s)}`);
  const graph = `${parts.join(';')};${segments.map((_, n) => `[v${n}][a${n}]`).join('')}concat=n=${segments.length}:v=1:a=1[vc][ac];[vc]format=yuv420p[vout];[ac]${clean}[aout]`;
  fs.mkdirSync(path.join(ROOT, 'assets/clips'), { recursive: true });
  fs.mkdirSync(path.join(ROOT, 'assets/data'), { recursive: true });
  ffGraph(inputs, graph, ['-map', '[vout]', '-map', '[aout]', '-c:v', 'libx264', '-preset', 'medium', '-crf', '16', '-g', String(fps), '-c:a', 'aac', '-b:a', '192k', '-movflags', '+faststart', path.join(ROOT, 'assets/clips', `${out}.mp4`)], path.join(ROOT, 'assets/clips'));

  // a separate webcam file, cut the same way (no audio: the voice is in the main clip)
  const cams = takes.map((t) => path.join(ROOT, 'raw', `${t}.cam.mp4`));
  const haveCam = cams.filter((c) => fs.existsSync(c)).length;
  if (haveCam && haveCam < cams.length) console.warn(`no webcam cut: only ${haveCam} of ${cams.length} takes have a raw/<take>.cam.mp4`);
  if (haveCam === cams.length) {
    const cg = segments.map((s, n) => `[${takes.indexOf(s.take)}:v]trim=start=${s.from}:end=${s.to},setpts=(PTS-STARTPTS)/${s.speed},fps=${fps}[c${n}]`).join(';')
      + `;${segments.map((_, n) => `[c${n}]`).join('')}concat=n=${segments.length}:v=1:a=0,format=yuv420p[cout]`;
    ffGraph(cams, cg, ['-map', '[cout]', '-c:v', 'libx264', '-crf', '18', '-g', String(fps), '-movflags', '+faststart', path.join(ROOT, 'assets/clips', `${out}-cam.mp4`)], path.join(ROOT, 'assets/clips'));
  }

  const segOut = segments.map((s) => ({ take: s.take, from: s.from, to: s.to, speed: s.speed, at: s.at, ...(s.label ? { label: s.label } : {}) }));
  const data = { clip: out, kind: 'recorded', duration, fps, viewport: { width: W, height: H }, segments: segOut, words: remapWords(segOut, words), events: [] };
  fs.writeFileSync(path.join(ROOT, 'assets/data', `${out}.js`), `window.__demo = window.__demo || {};\nwindow.__demo[${JSON.stringify(out)}] = ${JSON.stringify(data)};\n`);
  fs.writeFileSync(path.join(ROOT, 'assets/data', `${out}.json`), JSON.stringify({ duration, segments: segOut }, null, 1) + '\n');
  const real = Number(probe(path.join(ROOT, 'assets/clips', `${out}.mp4`)).format.duration);
  console.log(JSON.stringify({ out, duration, rendered: +real.toFixed(3), fps, pieces: report.length, flagged: report.filter((r) => r.notes).map((r) => ({ n: r.n, notes: r.notes })) }, null, 1));
}

// Real paths on both sides: a drive letter's case, a junction or a subst drive must not make the script do nothing.
const isMain = process.argv[1] && fs.realpathSync(path.resolve(process.argv[1])) === fs.realpathSync(fileURLToPath(import.meta.url));
if (isMain) { try { main(); } catch (e) { console.error(`edl: ${e.message}`); process.exit(1); } }
