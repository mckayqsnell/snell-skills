// Step 6: the edit list she reads and approves before anything renders.
//   node <skill>/scripts/editlist.mjs check  [edit/edl.json] [--work <folder>]   the exact pieces as JSON, with flags
//   node <skill>/scripts/editlist.mjs list   [edit/edl.json]                     edit/plan.md: keeps and cuts, plain words
//   node <skill>/scripts/editlist.mjs stills [edit/edl.json] [--pieces 1-8]      a frame from each piece, and contact sheets
//   node <skill>/scripts/editlist.mjs proxy  [edit/edl.json] [--pieces 3-5 | --joins 1-6] [--max 180]
//        a small, low-quality clip to check: whole pieces, or 2 s on each side of each join (never a full render)
// Every piece's edges are moved to a quiet spot near a word edge first (plan.mjs), so the times here are the ones
// the render cuts at.
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { args, workDir, source, ffmpeg, writeAtomic } from './media.mjs';
import { clock, pieceList } from './timeline.mjs';
import { resolvePlan } from './plan.mjs';

const said = (r, s) => {
  const ws = (r.words[s.src] || []).filter((w) => (w.start + w.end) / 2 >= s.from && (w.start + w.end) / 2 <= s.to);
  if (!ws.length) return '';
  const text = ws.map((w) => w.text).join(' ');
  return ws.length <= 16 ? text : `${ws.slice(0, 7).map((w) => w.text).join(' ')} … ${ws.slice(-6).map((w) => w.text).join(' ')}`;
};

export function planMd(r) {
  const { segments, plan, manifest: m } = r;
  const name = (id) => source(m, id).name;
  const kept = segments.reduce((a, s) => a + s.len, 0);
  const chapters = segments.filter((s) => s.chapter).length;
  const md = [`# Edit list: ${plan.title || r.name}`, '',
    `**${clock(r.total, 0)}** long, from ${clock(r.footage, 0)} of footage (${Math.round((kept / r.footage) * 100)}% kept). ${segments.length} pieces${chapters ? `, ${chapters} chapters` : ''}.`
    + `${r.cards.title ? ` Title card ${r.cards.seconds} s.` : ''}${r.cards.end ? ` End card ${r.cards.seconds} s.` : ''}`, '',
    'Read it top to bottom: this is the order the video plays. Say "looks good", or which piece to move, trim, add or drop.', ''];
  if (!segments[0].chapter) md.push('## (before the first chapter)', '');
  for (const s of segments) {
    if (s.chapter) md.push(...(s.n > 1 ? [''] : []), `## ${s.chapter} · at ${clock(Math.floor(s.at), 0)}`, '');
    const words = said(r, s);
    md.push(`${s.n}. **Keep** ${name(s.src)} ${clock(s.from)} to ${clock(s.to)} (${clock(s.len, 0)}). ${s.why || ''}${words ? `\n   “${words}”` : ''}`);
    for (const n of s.notes) md.push(`   - check: ${n}`);
  }
  const cut = r.cut;
  md.push('', `## Cut (${cut.length} parts, ${clock(cut.reduce((a, c) => a + c.to - c.from, 0), 0)})`, '');
  for (const c of cut) md.push(`- ${name(c.src)} ${clock(c.from)} to ${clock(c.to)} (${clock(c.to - c.from, 0)}): ${c.why}`);
  if (r.notes.length) md.push('', '## To check', '', ...r.notes.map((n) => `- ${n}`));
  return md.join('\n') + '\n';
}

async function stills(r, sel) {
  const dir = path.join(r.work, 'edit', 'preview');
  fs.rmSync(dir, { recursive: true, force: true }); fs.mkdirSync(dir, { recursive: true });
  let i = 0;
  for (const s of sel) {
    const src = source(r.manifest, s.src).path;
    await ffmpeg(['-ss', ((s.from + s.to) / 2).toFixed(2), '-i', src, '-frames:v', '1', '-vf', 'scale=480:-2', '-q:v', '4', path.join(dir, `piece-${String(s.n).padStart(3, '0')}.jpg`)]);
    fs.copyFileSync(path.join(dir, `piece-${String(s.n).padStart(3, '0')}.jpg`), path.join(dir, `.seq-${String(++i).padStart(3, '0')}.jpg`));
  }
  const sheets = [];
  for (let start = 1, k = 1; start <= i; start += 12, k++) {
    const rows = Math.ceil(Math.min(12, i - start + 1) / 4);
    const out = path.join(dir, `sheet-${k}.jpg`);
    await ffmpeg(['-start_number', String(start), '-i', path.join(dir, '.seq-%03d.jpg'), '-frames:v', '1', '-vf', `tile=4x${rows}:padding=6:color=white`, '-q:v', '4', out]);
    sheets.push(out);
  }
  for (const f of fs.readdirSync(dir)) if (f.startsWith('.seq-')) fs.rmSync(path.join(dir, f));
  return { stills: sel.map((s) => `piece-${String(s.n).padStart(3, '0')}.jpg`), sheets, note: 'sheets go left to right, top to bottom, in piece order' };
}

async function proxy(r, parts, max) {
  const out = path.join(r.work, 'edit', 'preview', 'proxy.mp4');
  fs.mkdirSync(path.dirname(out), { recursive: true });
  let total = 0; const take = [];
  for (const p of parts) { if (total >= max) break; const len = Math.min(p.to - p.from, max - total); take.push({ ...p, to: p.from + len }); total += len; }
  const inputs = take.flatMap((p) => ['-ss', p.from.toFixed(3), '-t', (p.to - p.from).toFixed(3), '-i', source(r.manifest, p.src).path]);
  const hasA = take.map((p) => Boolean(source(r.manifest, p.src).audio));
  const graph = take.map((p, i) => `[${i}:v]fps=30,scale=-2:360,setsar=1,format=yuv420p[v${i}];${hasA[i] ? `[${i}:a]aresample=48000,aformat=channel_layouts=stereo,afade=t=in:d=0.03,afade=t=out:st=${Math.max(0, p.to - p.from - 0.03).toFixed(3)}:d=0.03` : `anullsrc=r=48000:cl=stereo,atrim=duration=${(p.to - p.from).toFixed(3)}`}[a${i}]`).join(';')
    + `;${take.map((_, i) => `[v${i}][a${i}]`).join('')}concat=n=${take.length}:v=1:a=1[v][a]`;
  await ffmpeg([...inputs, '-filter_complex', graph, '-map', '[v]', '-map', '[a]', '-c:v', 'libx264', '-preset', 'ultrafast', '-crf', '32', '-c:a', 'aac', '-b:a', '96k', '-movflags', '+faststart', out]);
  return { proxy: out, seconds: +total.toFixed(1), parts: take.map((p) => `${p.label} ${clock(p.from)}-${clock(p.to)}`) };
}

async function main() {
  const { flags, rest } = args();
  const [cmd, file] = rest;
  const work = workDir(flags);
  const r = resolvePlan(work, file || 'edit/edl.json');
  const sel = flags.pieces ? pieceList(flags.pieces, r.segments.length).map((n) => r.segments[n - 1]) : r.segments;
  if (cmd === 'check') {
    console.log(JSON.stringify({ length: clock(r.total, 1), seconds: +r.total.toFixed(2), pieces: r.segments.map((s) => ({ n: s.n, src: s.src, from: +s.from.toFixed(3), to: +s.to.toFixed(3), at: clock(s.at), ...(s.chapter ? { chapter: s.chapter } : {}), ...(s.notes.length ? { notes: s.notes } : {}) })), shape: r.shape, cards: { title: r.cards.title?.kind || null, end: r.cards.end?.kind || null }, notes: r.notes }, null, 1));
  } else if (cmd === 'list') {
    const md = planMd(r);
    writeAtomic(path.join(work, 'edit', 'plan.md'), md);
    console.log(md);
  } else if (cmd === 'stills') {
    console.log(JSON.stringify(await stills(r, sel), null, 1));
  } else if (cmd === 'proxy') {
    let parts;
    if (flags.joins) {
      const ns = pieceList(flags.joins, r.segments.length - 1);
      parts = ns.flatMap((n) => { const a = r.segments[n - 1]; const b = r.segments[n]; return [{ src: a.src, from: Math.max(a.from, a.to - 2), to: a.to, label: `end of ${n}` }, { src: b.src, from: b.from, to: Math.min(b.to, b.from + 2), label: `start of ${n + 1}` }]; });
    } else parts = sel.map((s) => ({ src: s.src, from: s.from, to: s.to, label: `piece ${s.n}` }));
    if (parts.length > 40) throw new Error(`${parts.length} parts is too many for one proxy: pick fewer with --pieces or --joins`);
    console.log(JSON.stringify(await proxy(r, parts, Number(flags.max || 180)), null, 1));
  } else throw new Error('usage: node editlist.mjs check|list|stills|proxy [edit/edl.json] [--work <folder>]');
}

if (process.argv[1] && import.meta.url === pathToFileURL(fs.realpathSync(process.argv[1])).href) {
  main().catch((e) => { console.error(`editlist: ${e.message}`); process.exit(1); });
}
