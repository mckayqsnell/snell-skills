// Synced from shared/media/scripts/snap.mjs by pnpm run shared: edit it there.
// Where a cut may land in speech: snaps a kept piece's edges to word edges and to the quietest spot near them, and
// flags a join inside a phrase or an edge that still lands in sound. Used by demo-video's edl.mjs and edit-video.
//   import { snap, audioQuiet } from './snap.mjs';
//   snap({ from, to, ... }, words, audioQuiet(file))  ->  { ...piece, from, to, first, last, notes: [...] }
// words: [{ text, start, end }] in seconds (transcribe.mjs). audioQuiet reads any file ffmpeg can (a 16 kHz wav is fastest).
import './tool-path.mjs'; // Windows: find tools installed a moment ago
import { execFileSync } from 'node:child_process';

export const PRE = 0.05; export const POST = 0.08; export const PHRASE = 0.4; const TIGHT = 0.15; const EDGE = 0.04;

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
export const sentenceEnd = (word) => /[.?!]["')]?$/.test(word || '');
// A safe join: a real pause, or a sentence end with at least a short breath.
export const safeJoin = (gap, wordBefore) => gap >= PHRASE || (gap >= TIGHT && sentenceEnd(wordBefore));
// from: back to the start of the word it lands in (or the next word, if it lands in a pause), minus PRE, never
// earlier than halfway into the pause before. to: forward to the end of the word it lands in, plus POST, never past
// halfway into the pause after.
// With quiet(lo, hi) (the take's audio, see quietest()), each edge moves to the quietest spot near that word edge
// instead, and the pause is measured from the sound: transcripts often give words no gap at all.
export function snap(piece, words, quiet) {
  if ((piece.speed || 1) !== 1) {
    // speech always plays at 1x: a sped-up piece is muted, so say so if it has words in it
    const said = (words || []).filter((w) => w.end > piece.from && w.start < piece.to);
    return { ...piece, notes: said.length ? [`sped up ${piece.speed}x and muted, but ${said.length} words are said here ("${said.slice(0, 4).map((w) => w.text).join(' ')}…"): keep them at 1x or drop them on purpose`] : [] };
  }
  // a muted piece (a lead-in under the title, a tail under the dissolve) keeps its edges and is not flagged
  if (!words?.length || piece.mute) return { ...piece, notes: [] };
  // "exact": the user (or you, after measuring) set these edges: keep them, only check they land in quiet
  if (piece.exact) {
    const inside = words.filter((w) => w.start >= piece.from - 0.3 && w.end <= piece.to + 0.3);
    return { ...piece, first: inside[0]?.text, last: inside.at(-1)?.text, notes: loudEdges(piece.from, piece.to, quiet) };
  }
  const notes = [];
  let i = words.findIndex((w) => w.end > piece.from);
  if (i < 0) i = words.length - 1;
  const first = words[i];
  const startAt = Math.min(piece.from, first.start);
  const prevEnd = i > 0 ? words[i - 1].end : 0;
  let from = Math.max(startAt - PRE, prevEnd + (first.start - prevEnd) / 2, 0);
  let j = -1;
  for (let k = words.length - 1; k >= 0; k--) if (words[k].start < piece.to) { j = k; break; }
  if (j < i) j = i;
  const last = words[j];
  const endAt = Math.max(piece.to, last.end);
  const nextStart = j < words.length - 1 ? words[j + 1].start : Infinity;
  let to = Math.min(endAt + POST, nextStart === Infinity ? endAt + POST : last.end + (nextStart - last.end) / 2);
  let gapBefore = first.start - prevEnd; let gapAfter = nextStart - last.end;
  if (quiet) {
    // transcript times drift (0.3-0.8 s on real takes), so look a little past the neighbouring words too
    const a = quiet(Math.max(0, Math.min(prevEnd - 0.1, first.start - 0.3)), first.start + 0.15);
    // inside the quiet stretch, as close to the word as the padding allows, and 40 ms clear of the sound on
    // either side (the fade needs it; a cut right on a word's onset clicks)
    const inQuiet = (v, q) => (q.b - q.a > 2 * EDGE ? clamp(v, q.a + EDGE, q.b - EDGE) : (q.a + q.b) / 2);
    if (a) { from = a.quiet ? inQuiet(first.start - PRE, a) : a.t; if (a.quiet) gapBefore = Math.max(gapBefore, a.run); }
    const b = quiet(last.end - 0.15, Math.max(Math.min(nextStart + 0.1, last.end + 0.6), last.end + 0.3));
    if (b) { to = b.quiet ? inQuiet(last.end + POST, b) : b.t; if (b.quiet) gapAfter = Math.max(gapAfter, b.run); }
  }
  if (i > 0 && !safeJoin(gapBefore, words[i - 1].text)) notes.push(`starts inside a phrase (${Math.round(gapBefore * 1000)} ms pause before "${first.text}")${gapBefore < TIGHT ? ': words run together, cut elsewhere' : ''}`);
  if (j < words.length - 1 && !safeJoin(gapAfter, last.text)) notes.push(`ends inside a phrase (${Math.round(gapAfter * 1000)} ms pause after "${last.text}")${gapAfter < TIGHT ? ': words run together, cut elsewhere' : ''}`);
  notes.push(...loudEdges(from, to, quiet));
  return { ...piece, from: +from.toFixed(3), to: +to.toFixed(3), first: first.text, last: last.text, notes };
}
// An edge that lands in sound, whatever the transcript says: the check that catches drifting word times.
function loudEdges(from, to, quiet) {
  if (!quiet) return [];
  const out = [];
  const a = quiet(from, from + 0.03); const b = quiet(Math.max(0, to - 0.03), to);
  if (a && a.db > -35) out.push(`start lands in sound (${a.db} dB at ${from.toFixed(2)}): move it, or set the edges by hand with "exact": true`);
  if (b && b.db > -35) out.push(`end lands in sound (${b.db} dB at ${to.toFixed(2)}): move it, or set the edges by hand with "exact": true`);
  return out;
}
// The quietest 10 ms in a stretch of mono samples that starts at lo seconds: its time, its level, and how long the
// quiet around it lasts (windows within 6 dB of it or under -40 dBFS, and never over -38), from a to b. quiet is false when nothing
// there is quiet.
export function quietest(samples, rate, lo) {
  const n = Math.max(1, Math.round(rate * 0.01)); const db = [];
  for (let s = 0; s + n <= samples.length; s += n) {
    let sum = 0; for (let k = s; k < s + n; k++) sum += samples[k] * samples[k];
    db.push(10 * Math.log10(sum / n + 1e-12));
  }
  if (!db.length) return null;
  let m = 0; db.forEach((v, k) => { if (v < db[m]) m = k; });
  // quiet: within 6 dB of the floor, or anything under -40 dBFS (room tone varies), and never over -38
  const floor = db[m]; const ok = (v) => v <= Math.min(-38, Math.max(floor + 6, -40));
  let a = m; let b = m;
  while (a > 0 && ok(db[a - 1])) a--;
  while (b < db.length - 1 && ok(db[b + 1])) b++;
  const q = ok(floor);
  return { t: +(lo + (m + 0.5) * 0.01).toFixed(3), db: +floor.toFixed(1), quiet: q, run: q ? +((b - a + 1) * 0.01).toFixed(2) : 0,
    a: +(lo + (q ? a : m) * 0.01).toFixed(3), b: +(lo + ((q ? b : m) + 1) * 0.01).toFixed(3) };
}
// Reads a stretch of a take's audio for quietest(): mono 8 kHz floats.
export function audioQuiet(file) {
  return (lo, hi) => {
    if (!(hi > lo)) return null;
    const buf = execFileSync('ffmpeg', ['-v', 'error', '-ss', lo.toFixed(3), '-t', (hi - lo).toFixed(3), '-i', file, '-vn', '-ac', '1', '-ar', '8000', '-f', 'f32le', '-'], { maxBuffer: 1 << 24 });
    const len = Math.floor(buf.length / 4);
    return quietest(new Float32Array(buf.buffer.slice(buf.byteOffset, buf.byteOffset + len * 4)), 8000, lo);
  };
}
