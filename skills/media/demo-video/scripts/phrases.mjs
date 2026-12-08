// Synced from shared/media/scripts/phrases.mjs by pnpm run shared: edit it there.
// Word times into readable phrases, with fillers and "cut that" redos marked: the transcript an editor cuts from.
//   import { phrases } from './phrases.mjs';
//   phrases(words) -> [{ start, end, gapBefore, text, fillers, redo }]
//   coarseTimes(words) -> how many words touch the one before; coarse: true when that is most of them
// A new phrase starts after every sentence end and every pause of PHRASE s or more. Used by demo-video's cutplan.mjs
// and edit-video's transcript.mjs.
import { sentenceEnd, PHRASE } from './snap.mjs';

export const LONG = 1.5; // a pause worth marking in a transcript
export const FILLERS = new Set(['um', 'uh', 'umm', 'uhh', 'erm', 'er', 'hmm', 'mm']);
// what people say to mark a retake while recording
export const REDO = /\b(cut that|scratch that|let me (?:do|start) that (?:again|over)|start (?:that )?over|take two)\b/i;

export function phrases(words) {
  const out = []; let cur = null;
  words.forEach((w, i) => {
    const gap = i ? w.start - words[i - 1].end : Infinity;
    if (!cur || gap >= PHRASE || sentenceEnd(words[i - 1].text)) { if (cur) out.push(cur); cur = { start: w.start, end: w.end, words: [], gapBefore: i ? +gap.toFixed(2) : null }; }
    cur.words.push(w); cur.end = w.end;
  });
  if (cur) out.push(cur);
  return out.map((p) => {
    const text = p.words.map((w) => w.text).join(' ');
    const clean = (s) => s.toLowerCase().replace(/[^a-z' ]/g, '');
    return { start: +p.start.toFixed(2), end: +p.end.toFixed(2), gapBefore: p.gapBefore, text,
      fillers: p.words.filter((w) => FILLERS.has(clean(w.text))).length, redo: REDO.test(text) };
  });
}

// Coarse word times (most words touching the next, as whisper often gives) make snapping lean on the sound alone.
export function coarseTimes(words) {
  const touching = words.filter((w, k) => k && w.start - words[k - 1].end < 0.01).length;
  return { touching, coarse: words.length > 20 && touching > words.length / 2 };
}

// The warning for coarse times. Parakeet is only suggested when another engine made them: when Parakeet itself gives
// touching words, there is nothing better to install.
export function coarseWarning(engine) {
  const name = engine || 'this engine';
  const base = `warning: the word times are coarse (${name} gives most words no gap): cuts will lean on the sound alone.`;
  return /parakeet/i.test(String(engine || '')) ? base : `${base} Parakeet gives better times (tools/transcribe.md); ask before installing it, then delete the words folder and run this again.`;
}
