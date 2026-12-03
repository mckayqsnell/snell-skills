// Reads edit/edl.json (the edit list) into exact pieces: the times she approved, each edge moved to a quiet spot
// near a word edge (snap.mjs), laid end to end on whole frames. editlist.mjs and render.mjs both use it, so what
// she approves is what renders. The format is in references/edit-list.md.
import fs from 'node:fs';
import path from 'node:path';
import { readJson, loadManifest, source, hasFilter, fontFile } from './media.mjs';
import { parseTime, layout, gaps } from './timeline.mjs';
import { snap, audioQuiet } from './snap.mjs';

const even = (n) => Math.max(2, Math.round(n / 2) * 2);

// How the title and end cards will be made here: drawtext (ffmpeg's own text), a picture or video file the plan
// names (made with HyperFrames, say), or not at all.
export function cardModes(plan, work) {
  const c = plan.cards || {}; const notes = [];
  const drawtext = hasFilter('drawtext') && fontFile();
  const mode = (text, file, which) => {
    if (file) { const f = path.resolve(work, file); if (fs.existsSync(f)) return { kind: 'file', file: f }; notes.push(`the ${which} card file ${file} is not there`); }
    if (!text) return null;
    if (drawtext) return { kind: 'drawtext' };
    notes.push(`no ${which} card: this ffmpeg has no drawtext${hasFilter('drawtext') ? ' font' : ''}; make one with HyperFrames (references/render.md "Cards") or leave it out`);
    return null;
  };
  return { title: mode(c.title, c.titleFile, 'title'), end: mode(c.end, c.endFile, 'end'), seconds: Number(c.seconds || 4), notes };
}

export function outputShape(plan, sources) {
  const first = sources.find((s) => s.video) || {};
  const sh = first.video?.height || 720; const sw = first.video?.width || 1280;
  const height = even(Number(plan.output?.height) || Math.min(1080, sh));
  const width = even(Number(plan.output?.width) || (height * sw) / sh);
  const fps = Number(plan.output?.fps) || Math.min(30, Math.round(first.video?.fps || 30)) || 30;
  return { width, height, fps };
}

// The words a piece means: the first word whose middle is after "from" and the last whose middle is before "to".
// The transcript shows times to 0.1 s and engines often give touching words no gap, so an edge written at a phrase
// boundary can land a hair inside the word before. Aiming at the middle of the meant word lets snap() find it.
export function aim(piece, words) {
  const mid = (w) => (w.start + w.end) / 2;
  const first = words.find((w) => mid(w) > piece.from);
  const last = words.findLast((w) => mid(w) < piece.to);
  if (!first || !last || mid(last) < mid(first)) return piece;
  return { ...piece, from: mid(first), to: mid(last) };
}

// A quiet spot within 0.25 s, for a file with sound but no words.
function nudge(t, quiet) {
  const q = quiet(Math.max(0, t - 0.25), t + 0.25);
  return q?.quiet ? q.t : t;
}

export function resolvePlan(work, file = 'edit/edl.json', { snapEdges = true } = {}) {
  const planFile = path.resolve(work, file);
  const plan = readJson(planFile);
  const m = loadManifest(work);
  if (!Array.isArray(plan.keep) || !plan.keep.length) throw new Error(`${file} has no "keep" pieces`);
  const words = {}; const quiet = {};
  const notes = [];
  const pieces = plan.keep.map((k, i) => {
    const s = source(m, k.src);
    const from = parseTime(k.from); const to = parseTime(k.to);
    if (!(to > from)) throw new Error(`piece ${i + 1}: "to" (${k.to}) must come after "from" (${k.from})`);
    if (from < 0 || from > s.duration) throw new Error(`piece ${i + 1}: "from" ${k.from} is outside ${s.name} (0 to ${s.duration.toFixed(1)} s)`);
    const wav = path.join(work, 'audio', `${s.id}.wav`);
    const wf = path.join(work, 'words', `${s.id}.json`);
    if (!(s.id in words)) words[s.id] = fs.existsSync(wf) ? readJson(wf) : null;
    if (!(s.id in quiet)) quiet[s.id] = fs.existsSync(wav) ? audioQuiet(wav) : null;
    let p = { ...k, src: s.id, from, to: Math.min(to, s.duration) };
    if (snapEdges && words[s.id]?.length) p = snap(k.exact ? p : aim(p, words[s.id]), words[s.id], quiet[s.id]);
    else if (snapEdges && quiet[s.id] && !k.exact) p = { ...p, from: nudge(from, quiet[s.id]), to: Math.min(s.duration, nudge(p.to, quiet[s.id])), notes: [] };
    p.from = Math.max(0, p.from); p.to = Math.min(s.duration, p.to);
    return { ...p, notes: p.notes || [] };
  });
  // back-to-back pieces of the same file (split for a chapter) meet in the middle of their shared quiet, so no
  // sound plays twice at the join
  for (let i = 1; i < pieces.length; i++) {
    const a = pieces[i - 1]; const b = pieces[i];
    if (a.src === b.src && b.from < a.to && a.to - b.from < 0.5) { const mid = +((a.to + b.from) / 2).toFixed(3); a.to = mid; b.from = mid; }
  }
  // the same stretch kept twice is almost always a slip
  pieces.forEach((p, i) => pieces.slice(i + 1).forEach((q, j) => {
    if (p.src === q.src && Math.min(p.to, q.to) - Math.max(p.from, q.from) > 0.5) notes.push(`pieces ${i + 1} and ${i + j + 2} both keep ${p.src} ${p.from.toFixed(1)}-${Math.min(p.to, q.to).toFixed(1)} s`);
  }));
  const shape = outputShape(plan, m.sources.filter((s) => !s.error));
  const cards = cardModes(plan, work);
  const lead = cards.title ? cards.seconds : 0;
  const { segments, end } = layout(pieces, shape.fps, lead);
  const total = end + (cards.end ? cards.seconds : 0);
  const used = m.sources.filter((s) => !s.error);
  return {
    plan, planFile, manifest: m, work, segments, end, total, lead, shape, cards, words, notes: [...notes, ...cards.notes],
    cut: gaps(pieces, used, (plan.cuts || []).map((c) => ({ ...c, from: parseTime(c.from), to: parseTime(c.to) }))),
    name: String(plan.output?.name || plan.title || m.name || 'edited').toLowerCase().replace(/[^\w-]+/g, '-').replace(/^-+|-+$/g, '') || 'edited',
    footage: used.reduce((a, s) => a + s.duration, 0),
  };
}
