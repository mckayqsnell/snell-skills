// End-to-end run of the edit-video scripts on synthetic footage (ffmpeg testsrc2 and tones), with stand-in words
// (fake-transcribe.mjs, through EDIT_VIDEO_TRANSCRIBER) instead of a transcriber: preflight, chunked words with a resume, the transcript, an edit list, stills, a
// proxy, the render, and checks on the video, its chapters, the subtitles and the clips.
//   node scripts/ci/edit-video-run.mjs [scratch folder]
// check.sh step edit-video runs it; CI runs that on Linux, Windows and macOS.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const skill = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../skills/media/edit-video/scripts');
const tmp = path.resolve(process.argv[2] || fs.mkdtempSync(path.join(os.tmpdir(), 'ev-ci-')));
const footage = path.join(tmp, 'footage folder'); // a space, like Windows user folders
const work = path.join(tmp, 'work 100%'); // a % in the path must never be read as a frame number
fs.mkdirSync(footage, { recursive: true });
const fail = (m) => { console.error(`❌ edit-video: ${m}`); process.exit(1); };
const env = { ...process.env, EDIT_VIDEO_TRANSCRIBER: path.join(path.dirname(fileURLToPath(import.meta.url)), 'fake-transcribe.mjs') };
const node = (script, ...a) => execFileSync(process.execPath, [path.join(skill, script), ...a], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'], env });
const refused = (script, ...a) => spawnSync(process.execPath, [path.join(skill, script), ...a], { encoding: 'utf8', env });
const ff = (...a) => execFileSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', ...a]);
const t0 = Date.now();
const step = (m) => console.log(`  ${((Date.now() - t0) / 1000).toFixed(1)} s  ${m}`);

// Two files of different sizes and rates: sound for 2.2 s, then 0.8 s of quiet, like sentences. Part 2 is silent from
// 39 to 54 s, like a screen demo with no talking.
const tone = (d, f, quiet = 'gte(t\\,1e9)') => `aevalsrc='if(lt(mod(t\\,3)\\,2.2)*not(${quiet})\\,0.25*sin(2*PI*${f}*t)\\,0)':s=48000:d=${d}`;
ff('-f', 'lavfi', '-i', 'testsrc2=s=640x360:r=30:d=150', '-f', 'lavfi', '-i', tone(150, 220), '-c:v', 'libx264', '-preset', 'ultrafast', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-shortest', path.join(footage, 'part 1.mp4'));
ff('-f', 'lavfi', '-i', 'testsrc2=s=1280x720:r=25:d=60', '-f', 'lavfi', '-i', tone(60, 330, 'between(t\\,39\\,54)'), '-c:v', 'libx264', '-preset', 'ultrafast', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-shortest', path.join(footage, 'part 2.mov'));
step('made 2 test files (2:30 and 1:00)');

// preflight: refuses a work folder that holds the footage, or someone's folder with no manifest.json
if (refused('preflight.mjs', footage, '--work', footage).status === 0) fail('preflight used the footage folder as its work folder');
fs.mkdirSync(path.join(tmp, 'docs'), { recursive: true }); fs.writeFileSync(path.join(tmp, 'docs', 'notes.txt'), 'mine');
if (refused('preflight.mjs', footage, '--work', path.join(tmp, 'docs')).status === 0) fail('preflight used a folder that is not empty and has no manifest.json');
// preflight: probes, space, and a copy into the work folder that leaves the originals alone
const before = fs.statSync(path.join(footage, 'part 1.mp4')).mtimeMs;
const pre = JSON.parse(node('preflight.mjs', footage, '--work', work, '--copy', '--json'));
if (pre.files !== 2 || pre.sources[0].length !== '2:30' || pre.sources[1].length !== '1:00') fail(`preflight read ${JSON.stringify(pre.sources)}`);
if (!pre.warnings.some((w) => /differ in size/.test(w))) fail('preflight should warn that the files differ in size');
if (!fs.existsSync(path.join(work, 'source', 's1-part 1.mp4'))) fail('preflight --copy did not copy part 1');
if (fs.statSync(path.join(footage, 'part 1.mp4')).mtimeMs !== before) fail('an original changed');
step(`preflight: ${pre.length} of footage, needs ${pre.need}, ${pre.free} free`);

// words in 40 s pieces with 3 s overlap; then lose one piece and run again: only that piece is redone
node('words.mjs', '--work', work, '--chunk', '40', '--overlap', '3');
const man = JSON.parse(fs.readFileSync(path.join(work, 'manifest.json'), 'utf8'));
const s1 = man.sources[0];
if (s1.done.plan.length !== 4) fail(`2:30 in 40 s pieces should be 4 pieces, got ${s1.done.plan.length}`);
const w1 = JSON.parse(fs.readFileSync(path.join(work, 'words', 's1.json'), 'utf8'));
delete s1.done.chunks[2]; s1.done.words = false;
fs.writeFileSync(path.join(work, 'manifest.json'), JSON.stringify(man));
const again = node('words.mjs', '--work', work);
const redone = again.split('\n').filter((l) => /piece \d+ of \d+ done/.test(l));
if (redone.length !== 1 || !/piece 3 of 4/.test(redone[0])) fail(`a resume should redo only piece 3, it did: ${redone.join(' / ') || 'nothing'}`);
const w2 = JSON.parse(fs.readFileSync(path.join(work, 'words', 's1.json'), 'utf8'));
if (w2.length !== w1.length) fail(`the resumed words differ (${w1.length} then ${w2.length})`);
// every 3 s holds one stretch of sound: words must not repeat or go missing across the seams
const stretches = new Set(w2.map((w) => Math.floor(w.start / 3)));
if (stretches.size !== 50) fail(`expected words in all 50 stretches of part 1, got ${stretches.size}`);
for (let i = 1; i < w2.length; i++) if (w2[i].start < w2[i - 1].end - 0.05) fail(`words overlap at ${w2[i].start}: a seam was merged twice`);
step(`words: ${w2.length} in part 1, one lost piece redone on resume`);

node('transcript.mjs', '--work', work);
const tx = fs.readFileSync(path.join(work, 'transcript', 's1.md'), 'utf8');
if (!/## 0:00/.test(tx) || !/\[s1 0:00\.\d-0:02\.\d\]/.test(tx)) fail('transcript/s1.md has no timed lines');
step('transcript written');

fs.mkdirSync(path.join(work, 'edit'), { recursive: true });
fs.writeFileSync(path.join(work, 'edit', 'edl.json'), JSON.stringify({
  title: 'Test training', output: { name: 'test-training' },
  cards: { title: 'Test training: 100% done', subtitle: 'A synthetic run', end: 'Thanks for watching', seconds: 2 },
  subtitles: 'burn', clips: 'chapters',
  keep: [
    { src: 's1', from: '0:03', to: '0:20.4', why: 'the opening', chapter: 'Opening' },
    { src: 's1', from: '1:00', to: '1:30', why: 'the main idea', chapter: 'Main idea' },
    { src: 's2', from: 9, to: '0:35.5', why: 'the wrap-up', chapter: 'Wrap-up' },
    { src: 's2', from: '0:42', to: '0:51', why: 'the screen demo, no talking' },
  ],
  cuts: [{ src: 's1', from: '0:20', to: '1:00', why: 'setting up the screen' }],
}));
const chk = JSON.parse(node('editlist.mjs', 'check', '--work', work));
// edges move to the quiet in each 3 s stretch (2.2-3.0 s)
for (const p of chk.pieces.slice(0, 3)) for (const t of [p.from, p.to]) { const m = t % 3; if (m > 0.05 && m < 2.2) fail(`piece ${p.n} edge ${t} is inside a sound, not in the quiet`); }
// the silent stretch she keeps stays where it was written (moved at most 0.25 s to a quiet spot), never dropped
const demo = chk.pieces[3];
if (Math.abs(demo.from - 42) > 0.25 || Math.abs(demo.to - 51) > 0.25) fail(`the silent piece moved to ${demo.from}-${demo.to}, she kept 42-51`);
const list = node('editlist.mjs', 'list', '--work', work);
if (!/\| Main idea \|/.test(list) || !/setting up the screen/.test(list) || !/editlist\.mjs approve/.test(list)) fail(`list should print the summary with its chapters, its cuts and the approve line: ${list}`);
const planMd = fs.readFileSync(path.join(work, 'edit', 'plan.md'), 'utf8');
if (!/## Main idea/.test(planMd) || !/setting up the screen/.test(planMd)) fail('plan.md is missing a chapter or a reason');
if (!/## Opening · at 0:00/.test(planMd)) fail('plan.md should put the first chapter at 0:00, as the video does');
const st = JSON.parse(node('editlist.mjs', 'stills', '--work', work));
if (st.stills.length !== 4 || !fs.existsSync(st.sheets[0])) fail('stills did not make 4 frames and a sheet');
const px = JSON.parse(node('editlist.mjs', 'proxy', '--work', work, '--joins', '1-2'));
const pxp = JSON.parse(execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'stream=height:format=duration', '-of', 'json', px.proxy], { encoding: 'utf8' }));
if (pxp.streams[0].height !== 360 || Math.abs(Number(pxp.format.duration) - px.seconds) > 0.3) fail(`proxy is ${JSON.stringify(pxp)}`);
step(`edit list: ${chk.length} with cards (${chk.cards.title || 'no'} title card), stills, a ${px.seconds} s proxy`);

// render only what she approved: an edl.json changed after the list is refused until it is listed again
const edl = path.join(work, 'edit', 'edl.json');
const approved = fs.readFileSync(edl, 'utf8');
fs.writeFileSync(edl, approved.replace('the wrap-up', 'the wrap-up, changed'));
const stale = refused('render.mjs', '--work', work);
if (stale.status === 0 || !/not from this edl\.json/.test(stale.stderr)) fail(`render ran an edit list she had not seen: ${stale.stderr}`);
fs.writeFileSync(edl, approved);
// and a listed edit list is refused until she says yes (editlist.mjs approve)
const unapproved = refused('render.mjs', '--work', work);
if (unapproved.status === 0 || !/not approved yet/.test(unapproved.stderr)) fail(`render ran an edit list she had not approved: ${unapproved.stderr}`);
node('editlist.mjs', 'approve', '--work', work);
// the yes is to the cuts, not only to edl.json: new word times (words run again) move the cut points, so render
// refuses until the list is shown again
const wordsFile = path.join(work, 'words', 's1.json');
const wordsBefore = fs.readFileSync(wordsFile, 'utf8');
fs.writeFileSync(wordsFile, JSON.stringify(JSON.parse(wordsBefore).map((w) => ({ ...w, start: w.start + 0.7, end: w.end + 0.7 }))));
const moved = refused('render.mjs', '--work', work);
if (moved.status === 0 || !/not from this edl\.json/.test(moved.stderr)) fail(`render ran cuts she had not seen: ${moved.stderr}`);
fs.writeFileSync(wordsFile, wordsBefore);
const out = JSON.parse(node('render.mjs', '--work', work));
if (Math.abs(out.seconds - chk.seconds) > 0.2) fail(`the video is ${out.seconds} s, the plan ${chk.seconds} s`);
if (out.clips[0] && !/01-opening/.test(out.clips[0].file)) fail(`the first clip is ${out.clips[0].file}`);
if (out.chapters !== 3) fail(`the MP4 has ${out.chapters} chapters, expected 3`);
if (out.picture !== '640x360 30 fps') fail(`picture is ${out.picture}, expected the first file's 640x360 at 30 fps`);
const yt = fs.readFileSync(path.join(work, 'out', 'test-training-chapters.txt'), 'utf8').trim().split('\n');
if (yt.length !== 3 || !yt[0].startsWith('0:00 Opening')) fail(`chapters.txt is ${yt.join(' | ')}`);
const srt = fs.readFileSync(path.join(work, 'out', 'test-training.srt'), 'utf8');
const lead = chk.cards.title ? 2 : 0;
const firstCue = srt.match(/^1\n(\d\d):(\d\d):(\d\d),(\d{3}) -->/);
if (!firstCue) fail('the .srt has no first cue');
const firstAt = Number(firstCue[3]) + Number(firstCue[4]) / 1000;
if (firstAt < lead || firstAt > lead + 0.3) fail(`the first cue starts at ${firstAt} s; the cut starts with speech at ${lead} s`);
if (out.clips.length !== 3) fail(`expected 3 clips, got ${out.clips.length}`);
for (const c of out.clips) if (!fs.existsSync(c.file) || !fs.existsSync(c.file.replace(/\.mp4$/, '.srt'))) fail(`clip ${c.file} or its .srt is missing`);
const loud = spawnSync('ffmpeg', ['-hide_banner', '-nostats', '-i', out.video, '-af', 'ebur128', '-f', 'null', '-'], { encoding: 'utf8' }).stderr;
const lufs = Number([...loud.matchAll(/I:\s+(-?[\d.]+) LUFS/g)].pop()?.[1]);
if (!(Math.abs(lufs + 16) < 2)) fail(`loudness is ${lufs} LUFS, expected about -16`);
step(`render: ${out.length} with ${out.encoder}, ${out.chapters} chapters, ${out.cues} cues${out.burned ? ' burned in' : ''}, ${out.clips.length} clips, ${lufs} LUFS`);

// a second render only joins again: every piece is reused
const out2 = JSON.parse(node('render.mjs', '--work', work, '--no-clips'));
if (out2.pieces_encoded !== 0) fail(`a second render encoded ${out2.pieces_encoded} pieces again`);
step('second render reused every piece');
console.log(`✅ edit-video: preflight, chunked words with resume, transcript, edit list, stills, proxy, render (${out.encoder}), chapters, subtitles and clips work`);
for (const n of out.notes) console.log(`  note: ${n}`);
if (!process.argv[2]) fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 5 });
