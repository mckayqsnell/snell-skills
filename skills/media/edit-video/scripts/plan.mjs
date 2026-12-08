// Reads edit/edl.json (the edit list) into exact pieces: the times the user approved, each edge near speech moved to a
// quiet spot at a word edge (snap.mjs), every other edge only to the nearest quiet spot, laid end to end on whole frames. editlist.mjs and render.mjs both use it, so what
// the user approves is what renders. The format is in references/edit-list.md.
import fs from 'node:fs';
import crypto from 'node:crypto';
import path from 'node:path';
import { readJson, loadManifest, source, hasFilter, fontFile } from './media.mjs';
import { parseTime, layout, gaps } from './timeline.mjs';
import { snap, audioQuiet } from './snap.mjs';

const even = (n) => Math.max(2, Math.round(n / 2) * 2);

// How the title and end cards will be made here: drawtext (ffmpeg's own text), a picture or video file the plan
// names (made with HyperFrames, say), or not at all.
function cardModes(plan, work) {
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

// The size and frame rate of the video: output's when set (the fps the user picked from machine.mjs's suggestion),
// else the footage's, no taller than 1080 and no faster than 60 fps.
export function outputShape(plan, sources) {
  const first = sources.find((s) => s.video) || {};
  const sh = first.video?.height || 720; const sw = first.video?.width || 1280;
  const height = even(Number(plan.output?.height) || Math.min(1080, sh));
  const width = even(Number(plan.output?.width) || (height * sw) / sh);
  const fps = Number(plan.output?.fps) || Math.min(60, Math.round(first.video?.fps || 30)) || 30;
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

// A quiet spot within 0.25 s, for an edge away from speech.
function nudge(t, quiet) {
  if (!quiet) return t;
  const q = quiet(Math.max(0, t - 0.25), t + 0.25);
  if (!q?.quiet) return t;
  // already in the quiet stretch: stay put
  return t >= q.a && t <= q.b ? t : q.t;
}

// How far from speech an edge may be and still snap to the word: farther out, it is a silent stretch (a screen demo,
// a pause the user kept) and stays where it was written.
export const NEAR = 0.5;
// The edges of one piece. An edge within NEAR of the first or last word it keeps (or inside a word) snaps to that
// word's edge (snap.mjs); an edge farther from speech, or in a piece with no words, only moves to the nearest quiet
// spot. Speech is never cut, and silence the user kept is never dropped. With the sound, an edge with only quiet for NEAR
// on each side is in silence whatever the words say: engines often stretch a word across the pause before it.
export function placeEdges(piece, words, quiet) {
  if (!words?.length) return { ...piece, from: nudge(piece.from, quiet), to: nudge(piece.to, quiet), notes: [] };
  const kept = words.filter((w) => w.end > piece.from && w.start < piece.to);
  const silent = (t) => { const q = quiet?.(Math.max(0, t - NEAR), t + NEAR); return Boolean(q?.quiet && q.run >= 2 * NEAR - 0.02); };
  const nearStart = kept.length > 0 && kept[0].start - piece.from <= NEAR && !silent(piece.from);
  const nearEnd = kept.length > 0 && piece.to - kept.at(-1).end <= NEAR && !silent(piece.to);
  const snapped = nearStart || nearEnd ? snap(aim(piece, words), words, quiet) : { ...piece, notes: [] };
  const out = { ...snapped, from: nearStart ? snapped.from : nudge(piece.from, quiet), to: nearEnd ? snapped.to : nudge(piece.to, quiet) };
  // a note about an edge that did not snap is about the word edge it never moved to
  out.notes = snapped.notes.filter((n) => (nearStart || !/^start/.test(n)) && (nearEnd || !/^end/.test(n)));
  const loud = (t, which) => { const q = quiet?.(Math.max(0, t - 0.015), t + 0.015); return q && q.db > -35 ? [`${which} lands in sound (${q.db} dB at ${t.toFixed(2)}): move it, or set the edges by hand with "exact": true`] : []; };
  if (!nearStart) out.notes.push(...loud(out.from, 'start'));
  if (!nearEnd) out.notes.push(...loud(out.to, 'end'));
  return out;
}

// Edges that cut nothing: the very start or end of a file, or a join where the next piece of the same file goes on
// from the same time (a chapters-only job splits one file this way). They stay exactly as written: moving one would
// drop or repeat sound for no reason.
export function uncut(pieces, tol = 0.05) {
  return pieces.map((p, i) => {
    const prev = pieces[i - 1]; const next = pieces[i + 1];
    return {
      from: p.from <= tol || Boolean(prev && prev.src === p.src && Math.abs(prev.to - p.from) <= tol),
      to: (p.duration != null && p.to >= p.duration - tol) || Boolean(next && next.src === p.src && Math.abs(next.from - p.to) <= tol),
    };
  });
}

export function resolvePlan(work, file = 'edit/edl.json', { snapEdges = true } = {}) {
  const planFile = path.resolve(work, file);
  const plan = readJson(planFile);
  const edlBytes = fs.readFileSync(planFile);
  const m = loadManifest(work);
  if (!Array.isArray(plan.keep) || !plan.keep.length) throw new Error(`${file} has no "keep" pieces`);
  const words = {}; const quiet = {};
  const notes = [];
  const written = plan.keep.map((k) => { const s = source(m, k.src); return { src: s.id, from: parseTime(k.from), to: parseTime(k.to), duration: s.duration }; });
  const fixed = uncut(written);
  const pieces = plan.keep.map((k, i) => {
    const s = source(m, k.src);
    const from = parseTime(k.from); const to = parseTime(k.to);
    if (!(to > from)) throw new Error(`piece ${i + 1}: "to" (${k.to}) must come after "from" (${k.from})`);
    if (from < 0 || from > s.duration) throw new Error(`piece ${i + 1}: "from" ${k.from} is outside ${s.name} (0 to ${s.duration.toFixed(1)} s)`);
    const wav = path.join(work, 'audio', `${s.id}.wav`);
    const wf = path.join(work, 'words', `${s.id}.json`);
    if (!(s.id in words)) words[s.id] = fs.existsSync(wf) ? readJson(wf) : null;
    // the 16 kHz sound is quickest to read; once it is cleaned up, the file itself gives the same quiet spots
    if (!(s.id in quiet)) quiet[s.id] = s.audio ? audioQuiet(fs.existsSync(wav) ? wav : s.path) : null;
    let p = { ...k, src: s.id, from, to: Math.min(to, s.duration) };
    if (snapEdges && k.exact) p = snap(p, words[s.id] || [], quiet[s.id]);
    else if (snapEdges) p = placeEdges(p, words[s.id], quiet[s.id]);
    if (fixed[i].from) { p.from = from; p.notes = (p.notes || []).filter((n) => !/^start/.test(n)); }
    if (fixed[i].to) { p.to = Math.min(to, s.duration); p.notes = (p.notes || []).filter((n) => !/^end/.test(n)); }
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
  // cards last a whole number of frames, as render.mjs makes them
  cards.seconds = Math.round(cards.seconds * shape.fps) / shape.fps;
  const lead = cards.title ? cards.seconds : 0;
  const { segments, end } = layout(pieces, shape.fps, lead);
  const total = end + (cards.end ? cards.seconds : 0);
  const used = m.sources.filter((s) => !s.error);
  // What the user approves is tied to this exact edit: the edit list and the cuts made from it (the manifest, word
  // times and sound move the cut points). editlist.mjs list writes it into plan.md, approve into approved.txt, and
  // render.mjs works it out again and checks both, so a preflight or words run after the yes needs a new yes.
  const resolved = JSON.stringify({ segments: segments.map((g) => [g.src, +g.from.toFixed(3), +g.to.toFixed(3), +g.at.toFixed(3)]), shape, total: +total.toFixed(3) });
  const edlHash = crypto.createHash('sha1').update(edlBytes).update('\0').update(resolved).digest('hex').slice(0, 12);
  return {
    plan, planFile, edlHash, manifest: m, work, segments, end, total, lead, shape, cards, words, notes: [...notes, ...cards.notes],
    cut: gaps(pieces, used, (plan.cuts || []).map((c) => ({ ...c, from: parseTime(c.from), to: parseTime(c.to) }))),
    name: String(plan.output?.name || plan.title || m.name || 'edited').toLowerCase().replace(/[^\w-]+/g, '-').replace(/^-+|-+$/g, '') || 'edited',
    footage: used.reduce((a, s) => a + s.duration, 0),
  };
}
