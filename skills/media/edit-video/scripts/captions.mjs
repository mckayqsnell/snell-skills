// The caption clips for a HyperFrames composition, from the .srt render.mjs wrote (references/render.md "Subtitles").
//   node <skill>/scripts/captions.mjs --work <folder> [out/<name>.srt] [--out tmp/captions.html] [--track 1] [--lead <s>]
// Each cue keeps the subtitle rule (references/render.md "Subtitles"): at most 2 lines of about 42 characters. A cue that is longer is
// wrapped again, or split into two cues. Each line ends in <br>, so the page never joins or re-wraps them.
// Paste the clips into the composition's root, over the video. --lead shifts them (a title card before the video).
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { args, workDir } from './media.mjs';
import { parseSrt, fitCues, shiftCues } from './timeline.mjs';

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
// One .caption clip per cue, its lines joined by <br>, with nowrap so the page keeps those lines. A clip lasts at
// least 0.4 s, but never runs into the next one, so two captions never show at once.
export function captionHtml(list, { track = 1, chars = 42, lines = 2 } = {}) {
  const cues = fitCues(list, { chars, lines });
  return cues.map((c, i) => {
    const room = cues[i + 1] ? cues[i + 1].start - c.start : Infinity;
    const dur = Math.max(Math.min(0.4, room), c.end - c.start);
    return `<div id="cap-${i + 1}" class="clip caption" style="white-space: nowrap" data-start="${c.start.toFixed(3)}" data-duration="${dur.toFixed(3)}" data-track-index="${track}">${c.text.split('\n').map(esc).join('<br>')}</div>`;
  }).join('\n');
}

function main() {
  const { flags, rest } = args();
  const work = workDir(flags);
  const found = fs.existsSync(path.join(work, 'out')) ? fs.readdirSync(path.join(work, 'out')).filter((f) => f.endsWith('.srt')) : [];
  if (!rest[0] && found.length !== 1) throw new Error(found.length ? `out/ has ${found.length} .srt files: name one (out/<name>.srt)` : 'no .srt in out/: run render.mjs first (with "subtitles" on in edl.json)');
  const srt = path.resolve(work, rest[0] || path.join('out', found[0]));
  if (!fs.existsSync(srt)) throw new Error(`${srt} is not there`);
  const list = shiftCues(parseSrt(fs.readFileSync(srt, 'utf8')), Number(flags.lead) || 0);
  const out = path.resolve(work, flags.out || path.join('tmp', 'captions.html'));
  fs.mkdirSync(path.dirname(out), { recursive: true });
  const html = captionHtml(list, { track: Number(flags.track) || 1 });
  fs.writeFileSync(out, `${html}\n`);
  console.log(`${out}: ${html.split('\n').length} caption clips, at most 2 lines of 42 characters. Paste them into the composition's root as they are.`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(fs.realpathSync(process.argv[1])).href) {
  try { main(); } catch (e) { console.error(`captions: ${e.message}`); process.exit(1); }
}
