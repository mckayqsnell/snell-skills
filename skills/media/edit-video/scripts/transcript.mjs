// Step 5: a plain transcript to edit from, in parts small enough to read one at a time.
//   node <skill>/scripts/transcript.mjs [--work <folder>]
// transcript/<id>.md for a file up to 35 minutes, else transcript/<id>-1.md, <id>-2.md, … one per 30 minutes: one
// line per phrase with its time ([s1 12:04.2-12:09.8] ...), a heading every 5 minutes, and pauses of 1.5 s or more,
// fillers (um, uh) and redos ("cut that", "let me start over") marked. transcript/index.md lists every part with its
// times and size. The times are the ones edit/edl.json uses.
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { args, workDir, workPath, loadManifest, readJson, writeAtomic } from './media.mjs';
import { clock } from './timeline.mjs';
import { phrases, LONG } from './phrases.mjs';

export const PART = 1800;
// One source's transcript as parts: [{ name, from, to, md }]. A phrase goes in the part where it starts.
export function transcriptParts(s, words, { part = PART, every = 300 } = {}) {
  const count = s.duration > part + 300 ? Math.ceil(s.duration / part) : 1;
  const parts = Array.from({ length: count }, (_, k) => {
    const from = k * part; const to = k === count - 1 ? s.duration : (k + 1) * part;
    const name = count === 1 ? `${s.id}.md` : `${s.id}-${k + 1}.md`;
    const title = count === 1 ? `# ${s.id} · ${s.name} (${clock(s.duration, 0)})` : `# ${s.id} · ${s.name}, part ${k + 1} of ${count} (${clock(from, 0)} to ${clock(to, 0)})`;
    return { name, from, to, md: [title, '', `Each line: \`[${s.id} start-end]\` then what is said. Pauses of ${LONG} s or more, fillers and redos are marked.`, ''], mark: -1 };
  });
  for (const p of phrases(words)) {
    const part1 = parts[Math.min(count - 1, Math.floor(p.start / part))];
    const block = Math.floor(p.start / every);
    if (block !== part1.mark) { part1.mark = block; part1.md.push('', `## ${clock(block * every, 0)}`, ''); }
    if (p.gapBefore >= LONG) part1.md.push(`> pause ${p.gapBefore.toFixed(1)} s`);
    const flags = [p.fillers ? `${p.fillers} filler${p.fillers > 1 ? 's' : ''}` : null, p.redo ? 'REDO: drop this and what it redoes' : null].filter(Boolean);
    part1.md.push(`- \`[${s.id} ${clock(p.start)}-${clock(p.end)}]\` ${p.text}${flags.length ? `  **(${flags.join('; ')})**` : ''}`);
  }
  const tail = s.duration - (words.at(-1)?.end ?? 0);
  if (tail >= LONG) parts.at(-1).md.push(`> no speech for the last ${tail.toFixed(1)} s`);
  return parts.map(({ name, from, to, md }) => ({ name, from, to, md: md.join('\n') + '\n' }));
}

function main() {
  const { flags } = args();
  const work = workDir(flags);
  const m = loadManifest(work);
  const index = ['# Transcripts', '', `Each part is at most about ${PART / 60} minutes. Outline one part at a time (SKILL.md step 5). Times are h:mm:ss.s in the file.`, '', '| File | Name | Part | From | To | Words | Transcript |', '|---|---|---|---|---|---|---|'];
  const dir = workPath(work, 'transcript');
  fs.mkdirSync(dir, { recursive: true });
  for (const s of m.sources) {
    const wf = workPath(work, 'words', `${s.id}.json`);
    if (s.error || !fs.existsSync(wf)) { index.push(`| ${s.id} | ${s.name} | - | - | ${s.duration ? clock(s.duration, 0) : '?'} | - | ${s.audio ? 'not transcribed yet' : 'no sound'} |`); continue; }
    const words = readJson(wf);
    // parts from an earlier run of this file
    for (const f of fs.readdirSync(dir)) if (new RegExp(`^${s.id}(-\\d+)?\\.md$`).test(f)) fs.rmSync(path.join(dir, f));
    const parts = transcriptParts(s, words);
    parts.forEach((p, k) => {
      const out = workPath(work, 'transcript', p.name);
      writeAtomic(out, p.md);
      const n = words.filter((w) => w.start >= p.from && (k === parts.length - 1 || w.start < p.to)).length;
      index.push(`| ${s.id} | ${s.name} | ${k + 1} of ${parts.length} | ${clock(p.from, 0)} | ${clock(p.to, 0)} | ${n} | transcript/${p.name} (${Math.round(fs.statSync(out).size / 1024)} KB) |`);
    });
  }
  writeAtomic(workPath(work, 'transcript', 'index.md'), index.join('\n') + '\n');
  console.log(index.join('\n'));
}

if (process.argv[1] && import.meta.url === pathToFileURL(fs.realpathSync(process.argv[1])).href) {
  try { main(); } catch (e) { console.error(`transcript: ${e.message}`); process.exit(1); }
}
