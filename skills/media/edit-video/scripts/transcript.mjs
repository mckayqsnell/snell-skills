// Step 5: a plain transcript to edit from.
//   node <skill>/scripts/transcript.mjs [--work <folder>]
// transcript/<id>.md for each file: one line per phrase with its time ([s1 12:04.2-12:09.8] ...), a heading every
// 5 minutes, and pauses of 1.5 s or more, fillers (um, uh) and redos ("cut that", "let me start over") marked.
// transcript/index.md lists the files with their length and word count. The times are the ones edit/edl.json uses.
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { args, workDir, loadManifest, readJson, writeAtomic } from './media.mjs';
import { clock } from './timeline.mjs';
import { phrases, LONG } from './phrases.mjs';

export function transcriptMd(s, words, every = 300) {
  const md = [`# ${s.id} · ${s.name} (${clock(s.duration, 0)})`, '', `Each line: \`[${s.id} start-end]\` then what is said. Pauses of ${LONG} s or more, fillers and redos are marked.`, ''];
  let mark = -1;
  for (const p of phrases(words)) {
    const block = Math.floor(p.start / every);
    if (block !== mark) { mark = block; md.push('', `## ${clock(block * every, 0)}`, ''); }
    if (p.gapBefore >= LONG) md.push(`> pause ${p.gapBefore.toFixed(1)} s`);
    const flags = [p.fillers ? `${p.fillers} filler${p.fillers > 1 ? 's' : ''}` : null, p.redo ? 'REDO: drop this and what it redoes' : null].filter(Boolean);
    md.push(`- \`[${s.id} ${clock(p.start)}-${clock(p.end)}]\` ${p.text}${flags.length ? `  **(${flags.join('; ')})**` : ''}`);
  }
  const tail = s.duration - (words.at(-1)?.end ?? 0);
  if (tail >= LONG) md.push(`> no speech for the last ${tail.toFixed(1)} s`);
  return md.join('\n') + '\n';
}

function main() {
  const { flags } = args();
  const work = workDir(flags);
  const m = loadManifest(work);
  const index = ['# Transcripts', '', 'Read one file at a time (a long one in parts). Times are h:mm:ss.s in the file.', '', '| File | Name | Length | Words | Transcript |', '|---|---|---|---|---|'];
  for (const s of m.sources) {
    const wf = path.join(work, 'words', `${s.id}.json`);
    if (s.error || !fs.existsSync(wf)) { index.push(`| ${s.id} | ${s.name} | ${s.duration ? clock(s.duration, 0) : '?'} | - | ${s.audio ? 'not transcribed yet' : 'no sound'} |`); continue; }
    const words = readJson(wf);
    const out = path.join(work, 'transcript', `${s.id}.md`);
    writeAtomic(out, transcriptMd(s, words));
    index.push(`| ${s.id} | ${s.name} | ${clock(s.duration, 0)} | ${words.length} | transcript/${s.id}.md (${Math.round(fs.statSync(out).size / 1024)} KB) |`);
  }
  writeAtomic(path.join(work, 'transcript', 'index.md'), index.join('\n') + '\n');
  console.log(index.join('\n'));
}

if (process.argv[1] && import.meta.url === pathToFileURL(fs.realpathSync(process.argv[1])).href) {
  try { main(); } catch (e) { console.error(`transcript: ${e.message}`); process.exit(1); }
}
