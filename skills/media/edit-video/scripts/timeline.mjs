// The pure parts of edit-video: times, chunks, the cut timeline, subtitles and chapters. No ffmpeg here, so every
// function is unit-tested (scripts/edit-video.test.mjs).

// --- Times ---
// "1:02:03.5", "2:03", "75.2", "75.2s" or a number, to seconds.
export function parseTime(v) {
  if (typeof v === 'number' && Number.isFinite(v)) return v;
  const s = String(v ?? '').trim().replace(/s$/, '');
  if (!/^\d+(?::\d{1,2}){0,2}(?:\.\d+)?$/.test(s)) throw new Error(`"${v}" is not a time (write 1:02:03.5, 2:03 or 75.2)`);
  return s.split(':').reduce((acc, part) => acc * 60 + Number(part), 0);
}
// 3723.4 -> "1:02:03.4"; under an hour "2:03.4". digits: decimals on the seconds.
export function clock(sec, digits = 1) {
  const neg = sec < 0; let t = Math.abs(sec);
  const scale = 10 ** digits; t = Math.round(t * scale) / scale;
  const h = Math.floor(t / 3600); const m = Math.floor((t % 3600) / 60); const s = t - h * 3600 - m * 60;
  const ss = s.toFixed(digits).padStart(digits ? 3 + digits : 2, '0');
  return `${neg ? '-' : ''}${h ? `${h}:${String(m).padStart(2, '0')}` : m}:${ss}`;
}
// "00:01:02,345", as .srt files want it.
export function srtTime(sec) {
  const ms = Math.max(0, Math.round(sec * 1000));
  const p = (n, w = 2) => String(n).padStart(w, '0');
  return `${p(Math.floor(ms / 3600000))}:${p(Math.floor(ms / 60000) % 60)}:${p(Math.floor(ms / 1000) % 60)},${p(ms % 1000, 3)}`;
}

// --- Transcribing in chunks ---
// Pieces of about len seconds with overlap seconds of extra sound on each side, so no word is cut in half and a crash
// costs one piece. quiet(lo, hi) (optional) returns { t, quiet } for the quietest spot in a stretch: each boundary
// moves to the quietest spot within 20 s of where it would be. A last piece under a quarter of len joins the one before.
export function planChunks(duration, { len = 600, overlap = 5, quiet } = {}) {
  const bounds = [0];
  for (let b = len; b < duration - len / 4; b += len) {
    let at = b;
    if (quiet) { const q = quiet(Math.max(bounds.at(-1) + 1, b - 20), Math.min(duration - 1, b + 20)); if (q?.quiet) at = q.t; }
    bounds.push(+at.toFixed(3));
  }
  bounds.push(+duration.toFixed(3));
  const out = [];
  for (let k = 0; k < bounds.length - 1; k++) {
    out.push({ k, own: { from: bounds[k], to: bounds[k + 1] }, from: +Math.max(0, bounds[k] - overlap).toFixed(3), to: +Math.min(duration, bounds[k + 1] + overlap).toFixed(3) });
  }
  return out;
}
// The pieces still to transcribe: not marked done in the manifest, or marked done but their words file is gone.
export const pending = (plan, done = {}, exists = () => true) => plan.filter((c) => !(done[c.k] && exists(c.k)));
// Chunks' words (times from the chunk's start) into one list for the file. A word belongs to the chunk whose own
// range holds its middle, give or take SLACK s, so a word the two chunks time a little differently at a seam is kept by
// at least one. A word from a later chunk that is mostly covered by words an earlier chunk kept (or overlaps the same
// word there) was heard twice, and is kept once. fit (optional) adjusts each chunk's words, at file times, before any
// of that: fitToSound, so a word an engine stretched back to the chunk's start is placed where it is said.
const SLACK = 1;
export function mergeChunks(chunks, { fit = (ws) => ws } = {}) {
  const out = [];
  const norm = (t) => String(t).toLowerCase().replace(/[^\p{L}\p{N}']/gu, '');
  const heardBefore = (upto, w) => {
    let covered = 0;
    for (let k = upto - 1; k >= 0 && out[k].end > w.start - 2; k--) {
      const p = out[k]; const ov = Math.min(w.end, p.end) - Math.max(w.start, p.start);
      if (norm(p.text) === norm(w.text) && ov > -0.3) return true;
      covered += Math.max(0, ov);
    }
    return covered > 0.5 * (w.end - w.start);
  };
  chunks.forEach((c, i) => {
    const lo = i === 0 ? -Infinity : c.own.from - SLACK; const hi = i === chunks.length - 1 ? Infinity : c.own.to + SLACK;
    const before = out.length;
    for (const word of fit((c.words || []).map((w) => ({ text: w.text, start: +(w.start + c.from).toFixed(3), end: +(w.end + c.from).toFixed(3) })))) {
      const mid = (word.start + word.end) / 2;
      if (mid < lo || mid >= hi) continue;
      if (before && word.start < c.own.from + SLACK + 10 && heardBefore(before, word)) continue;
      out.push(word);
    }
  });
  return out.sort((a, b) => a.start - b.start);
}

// Engines stretch a word across the pause before it (whisper often by seconds), so subtitles and edges would show a
// word over silence. fitToSound trims each word to the sound inside it, given the file's silent stretches
// [[from, to], ...] in order. A word placed wholly in silence moves to where the sound starts again (the engine heard
// it, it only timed it early), with no length.
export function fitToSound(words, silences) {
  const out = []; let k = 0;
  for (const w of words) {
    while (k < silences.length && silences[k][1] <= w.start) k++;
    let { start, end } = w;
    const whole = k < silences.length && silences[k][0] <= start && silences[k][1] >= end ? silences[k] : null;
    if (whole) { start = whole[1]; end = whole[1]; } else {
      for (let j = k; j < silences.length && silences[j][0] < end; j++) {
        const [a, b] = silences[j];
        if (a <= start && b > start) start = b;
        if (a < end && b >= end) end = a;
      }
    }
    out.push({ ...w, start: +start.toFixed(3), end: +Math.max(start, end).toFixed(3) });
  }
  return out;
}

// --- The cut ---
// Pieces end to end on frames: each piece lasts a whole number of frames, so the picture and the sound never drift
// apart over hours. lead: seconds before the first piece (a title card).
export function layout(pieces, fps, lead = 0) {
  let at = lead;
  const segments = pieces.map((p, i) => {
    const frames = Math.max(1, Math.round((p.to - p.from) * fps));
    const s = { ...p, n: i + 1, frames, len: frames / fps, at: +at.toFixed(4) };
    at += s.len;
    return s;
  });
  return { segments, end: +at.toFixed(4) };
}
// The words heard in the cut, at their times in the cut (clamped to the piece), each with the piece it is in.
export function cutWords(segments, wordsBySrc) {
  const out = [];
  for (const s of segments) {
    for (const w of wordsBySrc[s.src] || []) {
      const mid = (w.start + w.end) / 2; // engines stretch a word into the pause beside it: its middle decides
      if (mid >= s.from && mid <= s.from + s.len) {
        out.push({ text: w.text, start: +(s.at + Math.max(0, w.start - s.from)).toFixed(3), end: +(s.at + Math.min(s.len, w.end - s.from)).toFixed(3), piece: s.n });
      }
    }
  }
  return out;
}
// Words into subtitle cues: at most 2 lines of 42 characters and 6 s, a new cue after a sentence end, a pause of
// 0.8 s or a new piece. A cue stays up to 0.5 s after its last word, never into the next one.
export function cues(words, { chars = 42, lines = 2, maxDur = 6, gap = 0.8 } = {}) {
  const out = []; let cur = null;
  const flush = () => { if (cur) out.push(cur); cur = null; };
  const textOf = (ws) => ws.map((w) => w.text).join(' ');
  for (const w of words) {
    if (cur) {
      const last = cur.words.at(-1);
      const tooLong = !fits(textOf([...cur.words, w]), chars, lines) || w.end - cur.start > maxDur;
      const sentence = /[.?!]["')]?$/.test(last.text) && textOf(cur.words).length >= chars / 2;
      if (w.piece !== last.piece || w.start - last.end >= gap || tooLong || sentence) flush();
    }
    if (!cur) cur = { start: w.start, words: [] };
    cur.words.push(w);
  }
  flush();
  return out.map((c, i) => {
    const next = out[i + 1];
    const end = Math.min(c.words.at(-1).end + 0.5, next ? next.start - 0.05 : Infinity);
    return { start: c.start, end: +Math.max(end, c.words.at(-1).end).toFixed(3), text: wrap(textOf(c.words), chars) };
  });
}
// The lines a text needs at chars a line, filled word by word (a word longer than a line gets its own).
export function greedyLines(text, chars = 42) {
  const out = [];
  for (const w of String(text).split(/\s+/).filter(Boolean)) {
    if (out.length && `${out.at(-1)} ${w}`.length <= chars) out[out.length - 1] += ` ${w}`; else out.push(w);
  }
  return out;
}
export const fits = (text, chars = 42, lines = 2) => greedyLines(text, chars).length <= lines;
// Two balanced lines when a cue is longer than one (each within chars when the text fits in two).
export function wrap(text, chars = 42) {
  text = String(text).replace(/\s+/g, ' ').trim();
  if (text.length <= chars) return text;
  const words = text.split(' '); let best = null;
  if (words.length < 2) return text; // one long word (a URL, say): nowhere to break it
  for (let i = 1; i < words.length; i++) {
    const a = words.slice(0, i).join(' '); const b = words.slice(i).join(' ');
    const score = Math.max(a.length, b.length);
    if (!best || score < best.score) best = { score, text: `${a}\n${b}` };
  }
  return best.text;
}
// Cues read back from an .srt (maybe edited by hand): each one wrapped again, and one that does not fit in lines
// lines of chars split into cues in turn, its time shared out by length. Captions built from these keep the rule.
export function parseSrt(text) {
  const t = (v) => { const [h, m, rest] = v.trim().replace(',', '.').split(':'); return Number(h) * 3600 + Number(m) * 60 + Number(rest); };
  return String(text).replace(/^\uFEFF/, '').replace(/\r/g, '').trim().split(/\n\s*\n/).map((b) => {
    const l = b.split('\n'); const i = l.findIndex((x) => x.includes('-->'));
    if (i < 0) return null;
    const [a, z] = l[i].split('-->');
    return { start: t(a), end: t(z), text: l.slice(i + 1).join(' ').trim() };
  }).filter((c) => c && c.text);
}
export function fitCues(list, { chars = 42, lines = 2 } = {}) {
  const out = [];
  for (const c of list) {
    const all = greedyLines(c.text, chars); const parts = [];
    for (let i = 0; i < all.length; i += lines) parts.push(all.slice(i, i + lines).join(' '));
    const total = parts.reduce((n, p) => n + p.length, 0); let at = c.start;
    for (const [k, p] of parts.entries()) {
      const end = k === parts.length - 1 ? c.end : at + ((c.end - c.start) * p.length) / total;
      out.push({ start: +at.toFixed(3), end: +end.toFixed(3), text: wrap(p, chars) });
      at = end;
    }
  }
  return out;
}
export const shiftCues = (list, by) => list.map((c) => ({ ...c, start: +(c.start + by).toFixed(3), end: +(c.end + by).toFixed(3) }));
export const toSrt = (list) => list.map((c, i) => `${i + 1}\n${srtTime(c.start)} --> ${srtTime(c.end)}\n${c.text}\n`).join('\n');

// --- Chapters ---
// One chapter per piece with a "chapter" label, running to the next one. The first always starts at 0 (it takes in
// the title card and any piece before it), the last runs to the end (the end card).
export function chapters(segments, end) {
  const marks = segments.filter((s) => s.chapter).map((s) => ({ title: String(s.chapter), start: s.at }));
  if (!marks.length) return [];
  marks[0].start = 0;
  return marks.map((m, i) => ({ ...m, end: i < marks.length - 1 ? marks[i + 1].start : end }));
}
// YouTube's chapter list for a description: "0:00 Welcome". YouTube shows chapters only with at least 3, the first
// at 0:00, and each at least 10 s long; anything else comes back as a warning.
export function youtubeChapters(list) {
  const long = list.length && list.at(-1).end >= 3600;
  const t = (s) => { const x = Math.floor(s); const h = Math.floor(x / 3600); const m = Math.floor((x % 3600) / 60); const ss = String(x % 60).padStart(2, '0'); return long ? `${h}:${String(m).padStart(2, '0')}:${ss}` : `${m}:${ss}`; };
  const warnings = [];
  if (list.length && list.length < 3) warnings.push(`YouTube shows chapters only when there are 3 or more (there are ${list.length})`);
  for (const c of list) if (c.end - c.start < 10) warnings.push(`"${c.title}" is under 10 s: YouTube needs every chapter to be 10 s or longer`);
  return { text: list.map((c) => `${t(c.start)} ${c.title}`).join('\n') + (list.length ? '\n' : ''), warnings };
}
// The chapters as an ffmpeg metadata file, so the MP4 itself carries them (players show them in the seek bar).
export function ffmetadata(list, title) {
  const esc = (s) => String(s).replace(/[=;#\\\n]/g, (c) => `\\${c}`);
  const out = [';FFMETADATA1', ...(title ? [`title=${esc(title)}`] : []), ''];
  for (const c of list) out.push('[CHAPTER]', 'TIMEBASE=1/1000', `START=${Math.round(c.start * 1000)}`, `END=${Math.round(c.end * 1000)}`, `title=${esc(c.title)}`, '');
  return out.join('\n');
}

// --- Clips ---
export const slug = (s) => String(s || '').toLowerCase().normalize('NFKD').replace(/[^\w\s-]/g, '').trim().replace(/[\s_-]+/g, '-').slice(0, 60) || 'clip';
// "3-5", "3,4,7" or [3, 4] (piece numbers from 1) to a sorted list.
export function pieceList(v, count) {
  const items = Array.isArray(v) ? v : String(v).split(',');
  const out = new Set();
  for (const it of items) {
    const m = String(it).trim().match(/^(\d+)(?:-(\d+))?$/);
    if (!m) throw new Error(`"${it}" is not a piece number or range (write 3, 3-5)`);
    const a = Number(m[1]); const b = Number(m[2] ?? m[1]);
    for (let n = Math.min(a, b); n <= Math.max(a, b); n++) { if (n < 1 || n > count) throw new Error(`there is no piece ${n} (the list has ${count})`); out.add(n); }
  }
  return [...out].sort((a, b) => a - b);
}
// The separate clips: "chapters" (one per chapter, as the video's chapters run: the first from piece 1), or
// [{ title, pieces }].
export function clipsFrom(spec, segments) {
  if (!spec || spec === 'none') return [];
  if (spec === 'chapters') {
    const starts = segments.map((s, i) => (s.chapter ? i : -1)).filter((i) => i >= 0);
    return starts.map((i, k) => ({ title: String(segments[i].chapter), pieces: segments.slice(k ? i : 0, starts[k + 1] ?? segments.length).map((s) => s.n) }));
  }
  if (!Array.isArray(spec)) throw new Error('"clips" is "none", "chapters" or a list of { "title", "pieces" }');
  return spec.map((c) => ({ title: c.title || 'Clip', pieces: pieceList(c.pieces, segments.length) }));
}

// --- What was cut ---
// For the edit list the user reads: the stretches of each source no piece keeps, with the plan's reason when it gives one.
export function gaps(keeps, sources, reasons = [], min = 1) {
  const out = [];
  for (const src of sources) {
    const ks = keeps.filter((k) => k.src === src.id).sort((a, b) => a.from - b.from);
    let at = 0;
    for (const k of [...ks, { from: src.duration, to: src.duration }]) {
      if (k.from - at >= min) {
        const why = reasons.find((r) => r.src === src.id && Math.min(r.to, k.from) - Math.max(r.from, at) > 0)?.why;
        out.push({ src: src.id, from: at, to: k.from, why: why || 'not kept' });
      }
      at = Math.max(at, k.to);
    }
  }
  return out;
}
