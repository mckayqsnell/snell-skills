// Step 4: the sound first, then the words, in pieces, so hours of footage never run as one giant job.
//   node <skill>/scripts/words.mjs [--work <folder>] [--only s1,s3] [--chunk 600] [--overlap 5] [--yes-download]
//   --yes-download  only after the user said yes: lets the transcriber download what it lacks (the HyperFrames CLI,
//                   a whisper model). Without it a missing piece stops the run with exit code 3 and says its size.
// 1. audio/<id>.wav: each file's sound as 16 kHz mono (small and quick to read; the originals are only read).
// 2. Each file in pieces of about --chunk seconds (10 min), split at a quiet spot, with --overlap seconds of extra
//    sound on each side so no word is cut in half. Each piece is transcribed on this machine (transcribe.mjs) and
//    saved as words/<id>/<n>.json, and manifest.json notes it done.
// 3. words/<id>.json: the pieces' words joined, each word once, and trimmed to the sound in it (no word over silence).
// Stopped half way (a closed laptop, a crash, Ctrl+C)? Run it again: it goes on from the first piece not done.
// EDIT_VIDEO_TRANSCRIBER=<module path> swaps in another transcriber with transcribe.mjs's contract (the tests use one).
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import { args, workDir, workPath, loadManifest, saveManifest, writeAtomic, readJson, renameRetry, ffmpeg, progress, lockWork } from './media.mjs';
import { planChunks, mergeChunks, fitToSound, pending, clock } from './timeline.mjs';
import { audioQuiet } from './snap.mjs';
import { coarseTimes, coarseWarning } from './phrases.mjs';

// The file's silent stretches: under -45 dB for half a second or more. Room tone louder than that finds none, and
// then no word is trimmed.
function silences(wav, duration) {
  const r = spawnSync('ffmpeg', ['-hide_banner', '-nostdin', '-nostats', '-i', wav, '-af', 'silencedetect=n=-45dB:d=0.5', '-f', 'null', '-'], { encoding: 'utf8', maxBuffer: 1 << 26, windowsHide: true });
  if (r.status !== 0) return [];
  const starts = [...r.stderr.matchAll(/silence_start: (-?[\d.]+)/g)].map((m) => Math.max(0, Number(m[1])));
  const ends = [...r.stderr.matchAll(/silence_end: ([\d.]+)/g)].map((m) => Number(m[1]));
  return starts.map((a, i) => [a, ends[i] ?? duration]);
}

async function extractAudio(work, s) {
  const out = workPath(work, 'audio', `${s.id}.wav`);
  if (s.done.audio && fs.existsSync(out)) return out;
  fs.mkdirSync(path.dirname(out), { recursive: true });
  const tick = progress(`sound of ${s.name}`);
  await ffmpeg(['-i', s.path, '-map', '0:a:0', '-vn', '-ac', '1', '-ar', '16000', '-c:a', 'pcm_s16le', '-f', 'wav', `${out}.part`], { total: s.duration, onProgress: tick });
  renameRetry(`${out}.part`, out);
  tick(1);
  return out;
}

async function main() {
  const { flags } = args();
  const work = workDir(flags);
  lockWork(work, 'words'); // one run at a time in a work folder
  const m = loadManifest(work);
  // the HyperFrames version preflight pinned: every piece uses the same one, even if a new one comes out mid-job
  if (m.hyperframes && !process.env.HYPERFRAMES_VERSION) process.env.HYPERFRAMES_VERSION = m.hyperframes;
  const only = flags.only ? String(flags.only).split(',') : null;
  const list = m.sources.filter((s) => !s.error && (!only || only.includes(s.id)));
  const save = () => saveManifest(work, m);
  // 1. every file's sound first: quick, and it shows a bad file before the long part
  for (const s of list) {
    if (!s.audio) { console.log(`${s.id} ${s.name}: no sound, skipped`); continue; }
    await extractAudio(work, s);
    s.done.audio = true; save();
  }
  const tmpDir = workPath(work, 'tmp', 'words');
  const alt = process.env.EDIT_VIDEO_TRANSCRIBER;
  const { transcribe } = await import(alt ? pathToFileURL(path.resolve(alt)).href : './transcribe.mjs');
  let warnedCoarse = false;
  // 2. the words, piece by piece
  const todo = list.filter((s) => s.audio);
  const total = todo.reduce((a, s) => a + s.duration, 0);
  let heard = todo.reduce((a, s) => a + Object.keys(s.done.chunks || {}).reduce((b, k) => b + ((s.done.plan?.[k]?.own.to ?? 0) - (s.done.plan?.[k]?.own.from ?? 0)), 0), 0);
  let spent = 0; let timed = 0;
  for (const s of todo) {
    const wav = workPath(work, 'audio', `${s.id}.wav`);
    if (s.done.words && fs.existsSync(workPath(work, 'words', `${s.id}.json`))) continue;
    if (!s.done.plan) {
      s.done.plan = planChunks(s.duration, { len: Number(flags.chunk || 600), overlap: Number(flags.overlap || 5), quiet: audioQuiet(wav) });
      s.done.chunks = {}; save();
    }
    const wordsFile = (k) => workPath(work, 'words', s.id, `${k}.json`);
    for (const c of pending(s.done.plan, s.done.chunks, (k) => fs.existsSync(wordsFile(k)))) {
      const wf = wordsFile(c.k);
      const piece = path.join(tmpDir, `${s.id}-${c.k}.wav`);
      fs.mkdirSync(tmpDir, { recursive: true });
      await ffmpeg(['-ss', String(c.from), '-t', String(c.to - c.from), '-i', wav, '-c:a', 'pcm_s16le', piece]);
      const t0 = Date.now();
      const words = transcribe(piece, { tmpDir, yesDownload: flags['yes-download'] === true });
      const took = (Date.now() - t0) / 1000;
      writeAtomic(wf, JSON.stringify(words) + '\n');
      fs.rmSync(piece, { force: true });
      s.done.chunks[c.k] = { words: words.length, took_s: Math.round(took), ...transcribe.last };
      save();
      const len = c.own.to - c.own.from; heard += len; spent += took; timed += len;
      const left = timed ? ((total - heard) * spent) / timed : 0;
      if (!warnedCoarse && coarseTimes(words).coarse) {
        warnedCoarse = true;
        console.log(coarseWarning(transcribe.last?.engine));
      }
      console.log(`${s.id} ${s.name}: piece ${c.k + 1} of ${s.done.plan.length} done (${clock(c.own.from, 0)}-${clock(c.own.to, 0)}, ${words.length} words, ${Math.round(took)} s). All files: ${Math.round((heard / total) * 100)}%${left > 1 ? `, about ${left > 90 ? `${Math.round(left / 60)} min` : `${Math.round(left)} s`} left` : ''}`);
    }
    // 3. one list of words for the file
    const chunks = s.done.plan.map((c) => ({ ...c, words: readJson(wordsFile(c.k)) }));
    const quiet = silences(wav, s.duration);
    const words = mergeChunks(chunks, { fit: (ws) => fitToSound(ws, quiet) });
    writeAtomic(workPath(work, 'words', `${s.id}.json`), JSON.stringify(words) + '\n');
    s.done.words = true; save();
    const engines = [...new Set(Object.values(s.done.chunks).map((c) => [c.engine, c.model].filter(Boolean).join(' ')))].join(', ');
    console.log(JSON.stringify({ source: s.id, name: s.name, words: words.length, pieces: chunks.length, engine: engines }));
  }
  fs.rmSync(tmpDir, { recursive: true, force: true });
  console.log('words: done. Next: transcript.mjs');
}

if (process.argv[1] && import.meta.url === pathToFileURL(fs.realpathSync(process.argv[1])).href) {
  main().catch((e) => { console.error(`words: ${e.message}`); process.exit(e.exitCode || 1); });
}
