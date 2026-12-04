// A stand-in transcriber for the edit-video tests, with transcribe.mjs's contract: a file in, [{ text, start, end }]
// out. Every stretch of sound becomes "words" 0.4 s long, the last one ending a sentence. No model, no download.
//   EDIT_VIDEO_TRANSCRIBER=scripts/ci/fake-transcribe.mjs node skills/media/edit-video/scripts/words.mjs --work <folder>
import { execFileSync, spawnSync } from 'node:child_process';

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

export function transcribe(file) {
  const r = spawnSync('ffmpeg', ['-hide_banner', '-nostdin', '-i', file, '-af', 'silencedetect=n=-35dB:d=0.3', '-f', 'null', '-'], { encoding: 'utf8' });
  const duration = Number(execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', file], { encoding: 'utf8' }));
  transcribe.last = { engine: 'fake' };
  return wordsFromSilence(String(r.stderr), duration);
}
