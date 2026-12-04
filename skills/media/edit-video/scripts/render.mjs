// Step 7: render what she approved.
//   node <skill>/scripts/render.mjs [edit/edl.json] [--work <folder>] [--encoder libx264] [--no-clips] [--clean]
// It renders only the list she approved: edit/plan.md must come from this exact edl.json (editlist.mjs list).
// 1. Picks the encoder: a hardware one when a 1 s test encode works (Windows NVENC, Quick Sync, AMF; macOS
//    VideoToolbox), else libx264.
// 2. Encodes each piece once, straight from the original at its exact times, fitted to one size and frame rate, with a
//    30 ms sound fade at each edge (and burned-in subtitles when asked and this ffmpeg has libass). Pieces are kept in
//    tmp/render/ under a name made from their settings: a second run (after a crash, or after changing a few pieces)
//    only encodes what changed.
// 3. Joins the pieces without encoding again (stream copy), sets the loudness for a voice (-16 LUFS, two passes), and
//    writes out/<name>.mp4 with chapter markers, out/<name>.srt, out/<name>-chapters.txt (YouTube) and
//    out/clips/<nn>-<title>.mp4 (with their own .srt) when the plan asks for clips.
// A hardware encoder that fails half way stops the render: run it again with --encoder libx264 (the pieces it already
// made are kept, but a different encoder encodes them all again). --clean deletes tmp/render/ at the end; keep it while
// she may still ask for changes.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import { args, workDir, workPath, samePath, source, ffmpeg, progress, pickEncoder, hasFilter, fontFile, probe, writeAtomic, renameRetry } from './media.mjs';
import { clock, cutWords, cues, shiftCues, toSrt, chapters, youtubeChapters, ffmetadata, clipsFrom, slug } from './timeline.mjs';
import { resolvePlan } from './plan.mjs';

const FADE = 0.03;
const hash = (o) => crypto.createHash('sha1').update(JSON.stringify(o)).digest('hex').slice(0, 12);
const AF = (len) => `aresample=48000,aformat=sample_fmts=s16:channel_layouts=stereo,atrim=0:${len.toFixed(4)},asetpts=PTS-STARTPTS,apad=whole_dur=${len.toFixed(4)},afade=t=in:d=${FADE},afade=t=out:st=${Math.max(0, len - FADE).toFixed(4)}:d=${FADE}`;
const fit = ({ width: W, height: H, fps }) => `fps=${fps},scale=${W}:${H}:force_original_aspect_ratio=decrease,pad=${W}:${H}:(ow-iw)/2:(oh-ih)/2:color=black,setsar=1`;
const STYLE = "force_style='FontSize=18,BorderStyle=3,Outline=1,Shadow=0,MarginV=22'";

async function encodePiece({ dir, shape, enc, inputs, vgraph, agraph, frames, len, key, srt }, onProgress) {
  const v = path.join(dir, `p-${key}.mp4`); const a = path.join(dir, `p-${key}.wav`);
  if (fs.existsSync(v) && fs.existsSync(a)) return { v, a, cached: true };
  if (srt) fs.writeFileSync(path.join(dir, `p-${key}.srt`), srt);
  const graph = `${vgraph}${srt ? `,subtitles=p-${key}.srt:${STYLE}` : ''},tpad=stop_mode=clone:stop=3[v];${agraph}[a]`;
  await ffmpeg([...inputs, '-filter_complex', graph,
    '-map', '[v]', '-frames:v', String(frames), ...enc.args, '-an', '-f', 'mp4', `${v}.part`,
    '-map', '[a]', '-c:a', 'pcm_s16le', '-f', 'wav', `${a}.part`], { cwd: dir, total: len, onProgress });
  renameRetry(`${v}.part`, v); renameRetry(`${a}.part`, a);
  if (srt) fs.rmSync(path.join(dir, `p-${key}.srt`), { force: true });
  return { v, a, cached: false };
}

function pieceJob(r, s, enc, dir, srt) {
  const src = source(r.manifest, s.src);
  const key = hash({ p: src.path, size: src.size, m: src.mtimeMs, from: s.from, frames: s.frames, shape: r.shape, enc, srt: srt || null });
  const inputs = ['-ss', s.from.toFixed(4), '-t', (s.len + 1).toFixed(3), '-i', src.path];
  if (!src.audio) inputs.push('-f', 'lavfi', '-t', s.len.toFixed(4), '-i', 'anullsrc=r=48000:cl=stereo');
  return { dir, shape: r.shape, enc, inputs, vgraph: `[0:v]${fit(r.shape)}`, agraph: `[${src.audio ? '0:a:0' : '1:a'}]${AF(s.len)}`, frames: s.frames, len: s.len, key, srt };
}

// A title or end card: ffmpeg's drawtext on a dark background, or a picture or video file, with silence under it.
function cardJob(r, which, mode, dir) {
  const c = r.plan.cards || {}; const { width: W, height: H, fps } = r.shape;
  const frames = Math.round(r.cards.seconds * fps); const len = frames / fps;
  const fade = `fade=t=in:d=0.4,fade=t=out:st=${(len - 0.4).toFixed(3)}:d=0.4`;
  const silence = ['-f', 'lavfi', '-t', len.toFixed(4), '-i', 'anullsrc=r=48000:cl=stereo'];
  if (mode.kind === 'file') {
    const still = /\.(png|jpe?g|webp|bmp)$/i.test(mode.file);
    return { dir, shape: r.shape, enc: r.enc, frames, len, key: hash({ which, file: mode.file, size: fs.statSync(mode.file).size, len, shape: r.shape, enc: r.enc }),
      inputs: [...(still ? ['-loop', '1', '-framerate', String(fps)] : []), '-t', len.toFixed(4), '-i', mode.file, ...silence], vgraph: `[0:v]${fit(r.shape)},${fade}`, agraph: `[1:a]${AF(len)}` };
  }
  const font = fontFile(); const ext = path.extname(font);
  fs.copyFileSync(font, path.join(dir, `card-font${ext}`)); // bare names in the filter: no Windows drive letters to escape
  const main = which === 'title' ? c.title : c.end; const sub = which === 'title' ? c.subtitle : c.endSubtitle;
  fs.writeFileSync(path.join(dir, `card-${which}.txt`), String(main));
  if (sub) fs.writeFileSync(path.join(dir, `card-${which}-sub.txt`), String(sub));
  const big = Math.round(H / 13); const small = Math.round(H / 26);
  // expansion=none: a % or a backslash in her text is drawn as typed
  const text = `drawtext=fontfile=card-font${ext}:textfile=card-${which}.txt:expansion=none:fontcolor=white:fontsize=${big}:line_spacing=${Math.round(big / 4)}:x=(w-text_w)/2:y=(h-text_h)/2${sub ? `-${Math.round(H / 16)}` : ''}`
    + (sub ? `,drawtext=fontfile=card-font${ext}:textfile=card-${which}-sub.txt:expansion=none:fontcolor=0xC8CCD4:fontsize=${small}:x=(w-text_w)/2:y=h/2+${Math.round(H / 20)}` : '');
  return { dir, shape: r.shape, enc: r.enc, frames, len, key: hash({ which, main, sub, len, shape: r.shape, enc: r.enc, font }),
    inputs: ['-f', 'lavfi', '-i', `color=c=0x15171c:s=${W}x${H}:r=${fps}:d=${len.toFixed(4)}`, ...silence], vgraph: `[0:v]${text},${fade},setsar=1`, agraph: `[1:a]${AF(len)}` };
}

// Two-pass loudness for a voice: measure the joined sound, then set it in one linear move while writing the MP4.
function measureLoudness(alist, dir) {
  const r = spawnSync('ffmpeg', ['-hide_banner', '-nostdin', '-nostats', '-f', 'concat', '-safe', '0', '-i', alist, '-af', 'loudnorm=I=-16:TP=-1.5:LRA=11:print_format=json', '-f', 'null', '-'], { cwd: dir, encoding: 'utf8', maxBuffer: 1 << 26 });
  const m = String(r.stderr).match(/\{[^{}]*"input_i"[^{}]*\}/);
  if (!m) throw new Error(`loudness measure failed: ${String(r.stderr).trim().split('\n').slice(-2).join(' | ')}`);
  const j = JSON.parse(m[0]);
  // silence measures as -inf: then there is nothing to set
  if (!Number.isFinite(Number(j.input_i))) return 'aresample=48000';
  return `loudnorm=I=-16:TP=-1.5:LRA=11:measured_I=${j.input_i}:measured_TP=${j.input_tp}:measured_LRA=${j.input_lra}:measured_thresh=${j.input_thresh}:offset=${j.target_offset}:linear=true,aresample=48000`;
}

async function join(dir, parts, out, { meta, title, total, label }) {
  const vlist = `list-${label}-v.txt`; const alist = `list-${label}-a.txt`;
  fs.writeFileSync(path.join(dir, vlist), parts.map((p) => `file '${path.basename(p.v)}'`).join('\n') + '\n');
  fs.writeFileSync(path.join(dir, alist), parts.map((p) => `file '${path.basename(p.a)}'`).join('\n') + '\n');
  const af = measureLoudness(alist, dir);
  const metaIn = meta ? ['-f', 'ffmetadata', '-i', `meta-${label}.txt`] : [];
  if (meta) fs.writeFileSync(path.join(dir, `meta-${label}.txt`), meta);
  fs.mkdirSync(path.dirname(out), { recursive: true });
  await ffmpeg(['-f', 'concat', '-safe', '0', '-i', vlist, '-f', 'concat', '-safe', '0', '-i', alist, ...metaIn,
    '-map', '0:v', '-map', '1:a', ...(meta ? ['-map_metadata', '2', '-map_chapters', '2'] : []), '-c:v', 'copy', '-af', af, '-c:a', 'aac', '-b:a', '160k',
    ...(title ? ['-metadata', `title=${title}`] : []), '-movflags', '+faststart', '-f', 'mp4', `${out}.part`], { cwd: dir, total, onProgress: progress(`joining ${path.basename(out)}`) });
  renameRetry(`${out}.part`, out);
}

async function main() {
  const { flags, rest } = args();
  const work = workDir(flags);
  const t0 = Date.now();
  const r = resolvePlan(work, rest[0] || 'edit/edl.json');
  const approved = fs.existsSync(path.join(work, 'edit', 'plan.md')) && fs.readFileSync(path.join(work, 'edit', 'plan.md'), 'utf8').includes(`edl.json ${r.edlHash}`);
  if (!approved) throw new Error('edit/plan.md is not from this edl.json: run editlist.mjs list, show her what changed, and render once she says it looks good');
  // never write over footage: an output that is a source file (or its copy) is refused
  const sources = r.manifest.sources.flatMap((s) => [s.original, s.path]).filter(Boolean);
  const guard = (file) => { if (sources.some((f) => samePath(f, file))) throw new Error(`refusing to write ${file}: it is one of the source files`); return file; };
  const dir = workPath(work, 'tmp', 'render');
  fs.mkdirSync(dir, { recursive: true });
  const enc = pickEncoder({ height: r.shape.height, fps: r.shape.fps, want: flags.encoder || process.env.EDIT_VIDEO_ENCODER });
  r.enc = { name: enc.name, args: enc.args };
  console.error(`encoder: ${enc.name}${enc.tried.length ? ` (not used: ${enc.tried.join('; ')})` : ''}`);
  console.error(`output: ${r.shape.width}x${r.shape.height} at ${r.shape.fps} fps, ${clock(r.total, 0)}, ${r.segments.length} pieces`);

  // subtitles: cues per piece, so a cue never spans a cut
  const subMode = r.plan.subtitles || 'none';
  const haveWords = Object.values(r.words).some((w) => w?.length);
  const words = cutWords(r.segments, Object.fromEntries(Object.entries(r.words).map(([k, v]) => [k, v || []])));
  const allCues = cues(words);
  const notes = [...r.notes];
  let burn = subMode === 'burn' && haveWords;
  if (burn && !hasFilter('subtitles')) { burn = false; notes.push('subtitles are not burned in: this ffmpeg has no libass (the "subtitles" filter). The .srt is next to the video: most players and YouTube load it.'); }
  if (subMode !== 'none' && !haveWords) notes.push('no subtitles: nothing was transcribed');

  // 1. encode the pieces
  const total = r.segments.reduce((a, s) => a + s.len, 0);
  const tick = progress('render');
  let doneSec = 0; const parts = []; let encoded = 0;
  const pieceCues = (s) => shiftCues(allCues.filter((c) => c.start >= s.at - 0.001 && c.start < s.at + s.len), -s.at).map((c) => ({ ...c, end: Math.min(c.end, s.len) }));
  for (const s of r.segments) {
    const srt = burn ? toSrt(pieceCues(s)) || null : null;
    const p = await encodePiece(pieceJob(r, s, r.enc, dir, srt), (f) => tick((doneSec + f * s.len) / total, `(piece ${s.n} of ${r.segments.length})`));
    if (!p.cached) encoded++;
    doneSec += s.len; tick(doneSec / total, `(piece ${s.n} of ${r.segments.length})`);
    parts.push({ ...p, n: s.n });
  }
  const title = r.cards.title ? await encodePiece(cardJob(r, 'title', r.cards.title, dir)) : null;
  const end = r.cards.end ? await encodePiece(cardJob(r, 'end', r.cards.end, dir)) : null;
  const tEncode = (Date.now() - t0) / 1000;

  // 2. the full video, with its chapters
  const out = workPath(work, 'out'); fs.mkdirSync(out, { recursive: true });
  const chs = chapters(r.segments, r.total);
  const main = guard(workPath(out, `${r.name}.mp4`));
  await join(dir, [title, ...parts, end].filter(Boolean), main, { meta: chs.length ? ffmetadata(chs, r.plan.title) : null, title: r.plan.title, total: r.total, label: 'main' });
  const written = [main];
  if (chs.length) {
    const yt = youtubeChapters(chs);
    const file = guard(workPath(out, `${r.name}-chapters.txt`));
    writeAtomic(file, yt.text); written.push(file);
    notes.push(...yt.warnings);
  }
  if (subMode !== 'none' && allCues.length) { const file = guard(workPath(out, `${r.name}.srt`)); writeAtomic(file, toSrt(allCues)); written.push(file); }

  // 3. the clips: the same encoded pieces, joined again
  const clips = flags['no-clips'] ? [] : clipsFrom(r.plan.clips, r.segments);
  const clipOut = [];
  for (const [i, c] of clips.entries()) {
    const segs = c.pieces.map((n) => r.segments[n - 1]);
    const len = segs.reduce((a, s) => a + s.len, 0);
    const file = guard(workPath(out, 'clips', `${String(i + 1).padStart(2, '0')}-${slug(c.title)}.mp4`));
    await join(dir, c.pieces.map((n) => parts[n - 1]), file, { title: c.title, total: len, label: `clip${i + 1}` });
    let at = 0; const cs = [];
    for (const s of segs) { cs.push(...shiftCues(pieceCues(s), at)); at += s.len; }
    if (subMode !== 'none' && cs.length) writeAtomic(guard(file.replace(/\.mp4$/, '.srt')), toSrt(cs));
    clipOut.push({ file, title: c.title, length: clock(len, 0) });
  }

  // check what was written
  const got = probe(main);
  const chapterCount = (JSON.parse(spawnSync('ffprobe', ['-v', 'error', '-show_chapters', '-of', 'json', main], { encoding: 'utf8' }).stdout).chapters || []).length;
  if (Math.abs(got.duration - r.total) > 0.5) notes.push(`the video is ${got.duration.toFixed(2)} s, the plan ${r.total.toFixed(2)} s: check the joins`);
  if (flags.clean) fs.rmSync(dir, { recursive: true, force: true });
  console.log(JSON.stringify({ video: main, length: clock(got.duration, 1), seconds: +got.duration.toFixed(2), size_mb: Math.round(got.size / 1e6), picture: `${got.video.width}x${got.video.height} ${got.video.fps} fps`, encoder: enc.name,
    chapters: chapterCount, cues: allCues.length, burned: burn, pieces_encoded: encoded, pieces_reused: r.segments.length - encoded, clips: clipOut, files: written,
    took_s: { encode: Math.round(tEncode), total: Math.round((Date.now() - t0) / 1000) }, notes }, null, 1));
}

if (process.argv[1] && import.meta.url === pathToFileURL(fs.realpathSync(process.argv[1])).href) {
  main().catch((e) => { console.error(`render: ${e.message}`); process.exit(1); });
}
