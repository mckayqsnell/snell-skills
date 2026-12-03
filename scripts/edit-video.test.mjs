// Unit tests for the edit-video scripts' pure parts: times, chunks and resume, the cut, subtitles, chapters, clips.
// The ffmpeg parts run end to end in scripts/ci/edit-video-run.mjs (check.sh step edit-video).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import {
  parseTime, clock, srtTime, planChunks, pending, mergeChunks, layout, cutWords, cues, wrap, shiftCues, toSrt,
  chapters, youtubeChapters, ffmetadata, pieceList, clipsFrom, gaps, slug,
} from '../skills/media/edit-video/scripts/timeline.mjs';
import { snap } from '../skills/media/edit-video/scripts/snap.mjs';
import { aim } from '../skills/media/edit-video/scripts/plan.mjs';
import { wordsFromSilence } from '../skills/media/edit-video/scripts/words.mjs';
import { cloudFolder, encoderCandidates, encoderArgs } from '../skills/media/edit-video/scripts/media.mjs';
import { spaceNeeded } from '../skills/media/edit-video/scripts/preflight.mjs';
import { transcriptMd } from '../skills/media/edit-video/scripts/transcript.mjs';

test('parseTime and clock: the times she reads are the times the plan takes', () => {
  assert.equal(parseTime('1:02:03.5'), 3723.5);
  assert.equal(parseTime('2:03'), 123);
  assert.equal(parseTime('75.2s'), 75.2);
  assert.equal(parseTime(12), 12);
  assert.throws(() => parseTime('two minutes'), /not a time/);
  assert.equal(clock(3723.46), '1:02:03.5');
  assert.equal(clock(65.04, 0), '1:05');
  assert.equal(clock(59.96), '1:00.0');
  assert.equal(parseTime(clock(4321.3)), 4321.3);
  assert.equal(srtTime(3723.4567), '01:02:03,457');
});

test('planChunks: 10-minute pieces with overlap, boundaries moved to quiet, no tiny last piece', () => {
  const c = planChunks(1500, { len: 600, overlap: 5 });
  assert.deepEqual(c.map((x) => [x.own.from, x.own.to]), [[0, 600], [600, 1200], [1200, 1500]]);
  assert.deepEqual([c[1].from, c[1].to], [595, 1205]);
  assert.equal(c[0].from, 0); assert.equal(c.at(-1).to, 1500);
  // 1300 s: the last 100 s is under a quarter of 600, so it joins the piece before
  assert.deepEqual(planChunks(1300, { len: 600 }).map((x) => x.own.to), [600, 1300]);
  // a quiet spot near the boundary wins
  const q = planChunks(1300, { len: 600, quiet: (lo, hi) => ({ t: (lo + hi) / 2 + 7, quiet: true }) });
  assert.equal(q[0].own.to, 607);
  assert.equal(planChunks(200, { len: 600 }).length, 1);
});

test('pending: a resume redoes only pieces not done, or whose words file is gone', () => {
  const plan = planChunks(2400, { len: 600 });
  const done = { 0: { words: 10 }, 1: { words: 12 }, 3: { words: 9 } };
  assert.deepEqual(pending(plan, done).map((c) => c.k), [2]);
  assert.deepEqual(pending(plan, done, (k) => k !== 1).map((c) => c.k), [1, 2]);
  assert.equal(pending(plan, {}).length, 4);
});

test('mergeChunks: words heard by two overlapping pieces are kept once, at file times', () => {
  const plan = planChunks(1210, { len: 600, overlap: 5 }); // [0-605], [595-1210]
  const a = { ...plan[0], words: [{ text: 'first', start: 1, end: 1.4 }, { text: 'seam.', start: 598.8, end: 599.3 }, { text: 'after', start: 601, end: 601.5 }] };
  // the second piece starts at 595 s: it hears "seam." and "after" too, a little off
  const b = { ...plan[1], words: [{ text: 'seam.', start: 3.85, end: 4.3 }, { text: 'after', start: 6.02, end: 6.5 }, { text: 'last', start: 600, end: 600.4 }] };
  const m = mergeChunks([a, b]);
  assert.deepEqual(m.map((w) => w.text), ['first', 'seam.', 'after', 'last']);
  assert.equal(m[2].start, 601.02); // "after" is past the seam: the second piece's word
  assert.equal(m[3].start, 1195);
  // the engine stretched a word into the quiet at the seam: both pieces keep it by its middle, but it is one word
  const c = { ...plan[0], words: [{ text: 'water.', start: 596, end: 599.9 }] };
  const d = { ...plan[1], words: [{ text: 'water.', start: 4.3, end: 7.2 }, { text: 'Okay', start: 9, end: 9.4 }] };
  assert.deepEqual(mergeChunks([c, d]).map((w) => w.text), ['water.', 'Okay']);
  // the same word said again later is kept
  const e = { ...plan[1], words: [{ text: 'water.', start: 12, end: 12.5 }] };
  assert.equal(mergeChunks([c, e]).length, 2);
});

test('edit list to cut times: edges snap to the quiet, pieces sit on whole frames, a title card shifts them', () => {
  const words = [{ text: 'Hello', start: 1.0, end: 1.4 }, { text: 'there.', start: 1.5, end: 2.0 }, { text: 'Next', start: 3.0, end: 3.5 }, { text: 'part.', start: 3.6, end: 4.2 }];
  const quiet = (lo, hi) => ({ t: (lo + hi) / 2, quiet: true, run: hi - lo, a: lo, b: hi, db: -60 });
  const p = snap({ src: 's1', from: parseTime('0:01.2'), to: parseTime('0:01.8') }, words, quiet);
  assert.ok(p.from < 1.0 && p.from > 0.8, `start ${p.from} moves before "Hello"`);
  assert.ok(p.to > 2.0 && p.to < 2.5, `end ${p.to} moves after "there."`);
  // touching words and a time rounded to 0.1 s: "from" 3.0 means "Next", even though "there." ends at 3.04
  const touching = [{ text: 'there.', start: 2.5, end: 3.04 }, { text: 'Next', start: 3.04, end: 3.5 }, { text: 'part.', start: 3.5, end: 4.0 }, { text: 'More', start: 4.0, end: 4.4 }];
  const meant = snap(aim({ src: 's1', from: 3.0, to: 4.0 }, touching), touching, null);
  assert.deepEqual([meant.first, meant.last], ['Next', 'part.']);
  const { segments, end } = layout([{ src: 's1', from: 0.95, to: 2.08 }, { src: 's1', from: 2.95, to: 4.25 }], 30, 4);
  assert.equal(segments[0].frames, 34);
  assert.equal(segments[0].at, 4);
  assert.equal(segments[1].at, +(4 + 34 / 30).toFixed(4));
  assert.equal(end, +(4 + (34 + 39) / 30).toFixed(4));
});

test('subtitles: words move to the cut, a cue never spans a cut, and shifting keeps their length', () => {
  const { segments } = layout([{ src: 's1', from: 10, to: 14 }, { src: 's2', from: 100, to: 103 }], 25, 2);
  const words = cutWords(segments, {
    s1: [{ text: 'cut', start: 9, end: 9.5 }, { text: 'Kept', start: 10.2, end: 10.6 }, { text: 'words.', start: 10.7, end: 11.2 }, { text: 'too', start: 13.8, end: 14.5 }],
    s2: [{ text: 'Other', start: 100.1, end: 100.5 }, { text: 'file', start: 100.6, end: 101 }],
  });
  assert.deepEqual(words.map((w) => [w.text, w.start]), [['Kept', 2.2], ['words.', 2.7], ['Other', 6.1], ['file', 6.6]]);
  const c = cues(words);
  assert.equal(c.length, 2, 'the cut between the files ends a cue');
  assert.equal(c[0].text, 'Kept words.');
  assert.ok(c[0].end <= c[1].start, 'cues never overlap');
  const shifted = shiftCues(c, -2);
  assert.equal(shifted[0].start, 0.2);
  assert.equal(+(shifted[1].end - shifted[1].start).toFixed(3), +(c[1].end - c[1].start).toFixed(3));
  assert.equal(toSrt(shifted.slice(0, 1)), '1\n00:00:00,200 --> 00:00:01,700\nKept words.\n');
});

test('cues: long speech splits into short two-line cues', () => {
  const many = Array.from({ length: 30 }, (_, i) => ({ text: `word${i}`, start: i * 0.3, end: i * 0.3 + 0.25, piece: 1 }));
  const c = cues(many);
  assert.ok(c.length >= 3);
  for (const q of c) {
    assert.ok(q.text.split('\n').length <= 2);
    for (const line of q.text.split('\n')) assert.ok(line.length <= 42, line);
    assert.ok(q.end - q.start <= 6.5);
  }
  assert.equal(wrap('short'), 'short');
});

test('chapters: the first starts at 0:00, each runs to the next, and the outputs agree', () => {
  const { segments, end } = layout([
    { src: 's1', from: 0, to: 30, chapter: 'Welcome' }, { src: 's1', from: 40, to: 70 },
    { src: 's2', from: 0, to: 45, chapter: 'Setting up' }, { src: 's2', from: 50, to: 80, chapter: 'Reports = done' },
  ], 30, 4);
  const ch = chapters(segments, end + 4);
  assert.deepEqual(ch.map((c) => [c.title, c.start]), [['Welcome', 0], ['Setting up', 64], ['Reports = done', 109]]);
  assert.equal(ch.at(-1).end, 143);
  const yt = youtubeChapters(ch);
  assert.equal(yt.text, '0:00 Welcome\n1:04 Setting up\n1:49 Reports = done\n');
  assert.deepEqual(yt.warnings, []);
  assert.match(youtubeChapters(ch.slice(0, 2)).warnings[0], /3 or more/);
  assert.match(youtubeChapters([{ title: 'Long', start: 0, end: 4000 }]).text, /^0:00:00 Long/);
  const meta = ffmetadata(ch, 'Training');
  assert.match(meta, /^;FFMETADATA1\ntitle=Training\n/);
  assert.match(meta, /START=64000\nEND=109000\ntitle=Setting up/);
  assert.match(meta, /title=Reports \\= done/);
});

test('clips: one per chapter, or the pieces she names', () => {
  const { segments } = layout([{ src: 's1', from: 0, to: 5 }, { src: 's1', from: 5, to: 9, chapter: 'A' }, { src: 's1', from: 9, to: 12 }, { src: 's1', from: 20, to: 25, chapter: 'B' }], 30);
  assert.deepEqual(clipsFrom('chapters', segments), [{ title: 'A', pieces: [2, 3] }, { title: 'B', pieces: [4] }]);
  assert.deepEqual(clipsFrom([{ title: 'Mine', pieces: '1,3-4' }], segments), [{ title: 'Mine', pieces: [1, 3, 4] }]);
  assert.deepEqual(clipsFrom('none', segments), []);
  assert.throws(() => pieceList('9', 4), /no piece 9/);
  assert.equal(slug('Reports: the basics!'), 'reports-the-basics');
});

test('gaps: what was cut, with her reasons', () => {
  const g = gaps([{ src: 's1', from: 10, to: 20 }, { src: 's1', from: 30, to: 40 }], [{ id: 's1', duration: 60 }, { id: 's2', duration: 30 }], [{ src: 's1', from: 21, to: 29, why: 'mic check' }]);
  assert.deepEqual(g.map((x) => [x.src, x.from, x.to, x.why]), [['s1', 0, 10, 'not kept'], ['s1', 20, 30, 'mic check'], ['s1', 40, 60, 'not kept'], ['s2', 0, 30, 'not kept']]);
});

test('wordsFromSilence: stand-in words fill each stretch of sound', () => {
  const log = '[silencedetect] silence_start: 2.2\n[silencedetect] silence_end: 3 | silence_duration: 0.8\n';
  const w = wordsFromSilence(log, 5);
  assert.ok(w.length >= 8);
  assert.ok(w.every((x) => x.end <= 2.2 + 1e-6 || x.start >= 3 - 1e-6));
  assert.ok(w.find((x) => x.end === 2.2).text.endsWith('.'));
});

test('transcriptMd: timed lines, 5-minute headings and long pauses', () => {
  const md = transcriptMd({ id: 's1', name: 'a.mp4', duration: 400 }, [{ text: 'Hi.', start: 1, end: 1.3 }, { text: 'Um', start: 310, end: 310.3 }, { text: 'so.', start: 310.4, end: 310.8 }]);
  assert.match(md, /## 0:00\n\n- `\[s1 0:01.0-0:01.3\]` Hi\./);
  assert.match(md, /## 5:00\n\n> pause 308.7 s\n- `\[s1 5:10.0-5:10.8\]` Um so\. {2}\*\*\(1 filler\)\*\*/);
});

test('cloudFolder: OneDrive, iCloud and the rest are spotted; a work folder is not', () => {
  const home = path.join(path.sep, 'home', 'ann');
  assert.equal(cloudFolder(path.join(home, 'OneDrive - Acme', 'Training', 'a.mp4'), {}), 'OneDrive');
  assert.equal(cloudFolder(path.join(home, 'Docs', 'a.mp4'), { OneDrive: path.join(home, 'Docs') }), 'OneDrive');
  assert.equal(cloudFolder(path.join(home, 'Library', 'Mobile Documents', 'x', 'a.mp4'), {}), 'iCloud');
  assert.equal(cloudFolder(path.join(home, 'Dropbox', 'a.mp4'), {}), 'Dropbox');
  assert.equal(cloudFolder(path.join(home, 'VideoWork', 'a.mp4'), {}), null);
});

test('encoders and space: hardware first on each OS, libx264 last; space grows with the footage', () => {
  assert.deepEqual(encoderCandidates('win32'), ['h264_nvenc', 'h264_qsv', 'h264_amf', 'libx264']);
  assert.deepEqual(encoderCandidates('darwin'), ['h264_videotoolbox', 'libx264']);
  assert.equal(encoderCandidates('linux').at(-1), 'libx264');
  assert.ok(encoderArgs('libx264', 1080, 30).includes('-crf'));
  assert.ok(encoderArgs('h264_qsv', 1080, 30).includes('nv12'));
  const four = spaceNeeded({ seconds: 4 * 3600, bytes: 20e9, copy: false });
  assert.ok(four > 10e9 && four < 30e9, `${four}`);
  assert.equal(spaceNeeded({ seconds: 4 * 3600, bytes: 20e9, copy: true }) - four, 20e9);
});
