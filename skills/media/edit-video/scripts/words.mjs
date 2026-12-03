// Step 4: the sound first, then the words, in pieces, so hours of footage never run as one giant job.
//   node <skill>/scripts/words.mjs [--work <folder>] [--only s1,s3] [--chunk 600] [--overlap 5] [--fake]
// 1. audio/<id>.wav: each file's sound as 16 kHz mono (small and quick to read; the originals are only read).
// 2. Each file in pieces of about --chunk seconds (10 min), split at a quiet spot, with --overlap seconds of extra
//    sound on each side so no word is cut in half. Each piece is transcribed on this machine (transcribe.mjs) and
//    saved as words/<id>/<n>.json, and manifest.json notes it done.
// 3. words/<id>.json: the pieces' words joined, each word once.
// Stopped half way (a closed laptop, a crash, Ctrl+C)? Run it again: it goes on from the first piece not done.
// --fake makes stand-in words from where the sound is (no transcriber): for tests only.
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync, spawnSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import { args, workDir, loadManifest, saveManifest, writeAtomic, readJson, ffmpeg, progress } from './media.mjs';
import { planChunks, mergeChunks, pending, clock } from './timeline.mjs';
import { audioQuiet } from './snap.mjs';

// Stand-in words for tests: every stretch of sound becomes "words" 0.4 s long, the last one ending a sentence.
export function fakeWords(file) {
  const r = spawnSync('ffmpeg', ['-hide_banner', '-nostdin', '-i', file, '-af', 'silencedetect=n=-35dB:d=0.3', '-f', 'null', '-'], { encoding: 'utf8' });
  const duration = Number(execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', file], { encoding: 'utf8' }));
  return wordsFromSilence(String(r.stderr), duration);
}
const VOCAB = ['open', 'the', 'menu', 'then', 'pick', 'a', 'report', 'and', 'save', 'it'];
export function wordsFromSilence(log, duration) {
  const starts = [...log.matchAll(/silence_start: ([\d.]+)/g)].map((m) => Number(m[1]));
  const ends = [...log.matchAll(/silence_end: ([\d.]+)/g)].map((m) => Number(m[1]));
  const sound = []; let at = 0;
  starts.forEach((s, i) => { if (s - at > 0.2) sound.push([at, s]); at = ends[i] ?? duration; });
  if (duration - at > 0.2) sound.push([at, duration]);
  const words = []; let n = 0;
  for (const [a, b] of sound) {
    const count = Math.max(1, Math.round((b - a) / 0.4));
    for (let k = 0; k < count; k++) {
      const w = VOCAB[n++ % VOCAB.length];
      words.push({ text: k === count - 1 ? `${w}.` : w, start: +(a + ((b - a) * k) / count).toFixed(3), end: +(a + ((b - a) * (k + 1)) / count).toFixed(3) });
    }
  }
  return words;
}

async function extractAudio(work, s) {
  const out = path.join(work, 'audio', `${s.id}.wav`);
  if (s.done.audio && fs.existsSync(out)) return out;
  fs.mkdirSync(path.dirname(out), { recursive: true });
  const tick = progress(`sound of ${s.name}`);
  await ffmpeg(['-i', s.path, '-map', '0:a:0', '-vn', '-ac', '1', '-ar', '16000', '-c:a', 'pcm_s16le', '-f', 'wav', `${out}.part`], { total: s.duration, onProgress: tick });
  fs.renameSync(`${out}.part`, out);
  tick(1);
  return out;
}

async function main() {
  const { flags } = args();
  const work = workDir(flags);
  const m = loadManifest(work);
  const only = flags.only ? String(flags.only).split(',') : null;
  const list = m.sources.filter((s) => !s.error && (!only || only.includes(s.id)));
  const save = () => saveManifest(work, m);
  // 1. every file's sound first: quick, and it shows a bad file before the long part
  for (const s of list) {
    if (!s.audio) { console.log(`${s.id} ${s.name}: no sound, skipped`); continue; }
    await extractAudio(work, s);
    s.done.audio = true; save();
  }
  let transcribe = null; const tmpDir = path.join(work, 'tmp', 'words');
  if (!flags.fake) ({ transcribe } = await import('./transcribe.mjs'));
  // 2. the words, piece by piece
  const todo = list.filter((s) => s.audio);
  const total = todo.reduce((a, s) => a + s.duration, 0);
  let heard = todo.reduce((a, s) => a + Object.keys(s.done.chunks || {}).reduce((b, k) => b + ((s.done.plan?.[k]?.own.to ?? 0) - (s.done.plan?.[k]?.own.from ?? 0)), 0), 0);
  let spent = 0; let timed = 0;
  for (const s of todo) {
    const wav = path.join(work, 'audio', `${s.id}.wav`);
    if (s.done.words && fs.existsSync(path.join(work, 'words', `${s.id}.json`))) continue;
    if (!s.done.plan) {
      s.done.plan = planChunks(s.duration, { len: Number(flags.chunk || 600), overlap: Number(flags.overlap || 5), quiet: audioQuiet(wav) });
      s.done.chunks = {}; save();
    }
    const wordsFile = (k) => path.join(work, 'words', s.id, `${k}.json`);
    for (const c of pending(s.done.plan, s.done.chunks, (k) => fs.existsSync(wordsFile(k)))) {
      const wf = wordsFile(c.k);
      const piece = path.join(tmpDir, `${s.id}-${c.k}.wav`);
      fs.mkdirSync(tmpDir, { recursive: true });
      await ffmpeg(['-ss', String(c.from), '-t', String(c.to - c.from), '-i', wav, '-c:a', 'pcm_s16le', piece]);
      const t0 = Date.now();
      const words = flags.fake ? fakeWords(piece) : transcribe(piece, { tmpDir });
      const took = (Date.now() - t0) / 1000;
      writeAtomic(wf, JSON.stringify(words) + '\n');
      fs.rmSync(piece, { force: true });
      s.done.chunks[c.k] = { words: words.length, took_s: Math.round(took), ...(flags.fake ? { engine: 'fake' } : transcribe.last) };
      save();
      const len = c.own.to - c.own.from; heard += len; spent += took; timed += len;
      const left = timed ? ((total - heard) * spent) / timed : 0;
      console.log(`${s.id} ${s.name}: piece ${c.k + 1} of ${s.done.plan.length} done (${clock(c.own.from, 0)}-${clock(c.own.to, 0)}, ${words.length} words, ${Math.round(took)} s). All files: ${Math.round((heard / total) * 100)}%${left > 1 ? `, about ${left > 90 ? `${Math.round(left / 60)} min` : `${Math.round(left)} s`} left` : ''}`);
    }
    // 3. one list of words for the file
    const chunks = s.done.plan.map((c) => ({ ...c, words: readJson(path.join(work, 'words', s.id, `${c.k}.json`)) }));
    const words = mergeChunks(chunks);
    writeAtomic(path.join(work, 'words', `${s.id}.json`), JSON.stringify(words) + '\n');
    s.done.words = true; save();
    const engines = [...new Set(Object.values(s.done.chunks).map((c) => [c.engine, c.model].filter(Boolean).join(' ')))].join(', ');
    console.log(JSON.stringify({ source: s.id, name: s.name, words: words.length, pieces: chunks.length, engine: engines }));
  }
  fs.rmSync(path.join(work, 'tmp', 'words'), { recursive: true, force: true });
  console.log('words: done. Next: transcript.mjs');
}

if (process.argv[1] && import.meta.url === pathToFileURL(fs.realpathSync(process.argv[1])).href) {
  main().catch((e) => { console.error(`words: ${e.message}`); process.exit(1); });
}
