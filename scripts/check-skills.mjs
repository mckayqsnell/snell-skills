#!/usr/bin/env node
// check-skills.mjs: checks every tracked skills/<group>/<name>/SKILL.md.
//
//   node scripts/check-skills.mjs frontmatter
//     The frontmatter is valid YAML, `name` matches the folder name, and
//     `description` is there and fits in the skill listing. Claude Code cuts
//     description + when_to_use at 1,536 characters:
//     https://code.claude.com/docs/en/skills#skill-descriptions-are-cut-short
//
//   node scripts/check-skills.mjs links
//     In every Markdown file of a skill (not its built kit/): each path named under
//     references/, platforms/, scripts/, tools/ or os/ exists in the skill's folder,
//     each relative Markdown link ([text](file.md)) and each `../path` in backticks
//     points at a file that exists, and a tool note's `other-note.md` is a sibling.
//
//   node scripts/check-skills.mjs docs
//     Every skill folder is named in README.md, in plugin.json's description
//     and in marketplace.json's plugin description, so the lists can't drift.
//
//   node scripts/check-skills.mjs rules
//     The skill rules, in shared/ and in skill files that are not synced copies:
//     a skill with tools/install.md and scripts/install.mjs keeps the plan gate and
//     the install gate in its SKILL.md; HyperFrames runs only through hf.mjs or
//     install.mjs (one version per job, telemetry off); a media script reads JSON
//     through readJson (a BOM or UTF-16 from Windows breaks JSON.parse); and no
//     Markdown tells Windows PowerShell 5.1 to write a file with `>` or
//     Out-File -Encoding utf8.
//
//   node scripts/check-skills.mjs encoding
//     No .json starts with a BOM, and a .ps1 with non-ASCII text has one.
//
// In GitHub Actions each problem is also an ::error annotation on its file and line,
// so it shows on the pull request.
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const ROOT = path.resolve(import.meta.dirname, '..');
const DESCRIPTION_MAX = 1536;

const mode = process.argv[2];
const MODES = ['frontmatter', 'links', 'docs', 'rules', 'encoding'];
if (!MODES.includes(mode)) {
  console.error(`usage: node scripts/check-skills.mjs <${MODES.join('|')}>`);
  process.exit(2);
}

const skillFiles = execFileSync('git', ['ls-files', 'skills/*/*/SKILL.md'], { cwd: ROOT, encoding: 'utf8' })
  .split('\n').filter(Boolean);
if (skillFiles.length === 0) {
  console.error('❌ No skills/<group>/<name>/SKILL.md files are tracked');
  process.exit(1);
}

const problems = [];
const where = [];
const seen = new Set();
// One message per file, line and path, even when a line names it twice.
const fail = (file, line, msg, key = msg) => {
  if (seen.has(`${file}:${line}:${key}`)) return;
  seen.add(`${file}:${line}:${key}`);
  problems.push(`${file}${line ? `:${line}` : ''}: ${msg}`);
  where.push({ file, line, msg });
};
// GitHub's workflow commands: escape % and line breaks, and also : and , in the file name.
const ghEscape = (s, prop = false) => {
  const t = String(s).replace(/%/g, '%25').replace(/\r/g, '%0D').replace(/\n/g, '%0A');
  return prop ? t.replace(/:/g, '%3A').replace(/,/g, '%2C') : t;
};
// Tracked files, plus new files git doesn't ignore, that are still on disk.
const listFiles = (...patterns) =>
  execFileSync('git', ['ls-files', '-co', '--exclude-standard', '--', ...patterns], { cwd: ROOT, encoding: 'utf8' })
    .split('\n').filter((f) => f && fs.existsSync(path.join(ROOT, f)));
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

if (mode === 'frontmatter') {
  const { parse } = await import('yaml');
  for (const file of skillFiles) {
    const text = fs.readFileSync(path.join(ROOT, file), 'utf8');
    const folder = path.basename(path.dirname(file));
    const m = text.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n/);
    if (!m) { fail(file, 1, 'no frontmatter: the file must start with a --- block'); continue; }
    // File line of a top-level key (the frontmatter starts on line 2).
    const fmLines = m[1].split(/\r?\n/);
    const lineOf = (key) => { const i = fmLines.findIndex((l) => l.startsWith(`${key}:`)); return i < 0 ? 1 : i + 2; };
    let fm;
    try {
      fm = parse(m[1]);
    } catch (err) {
      const line = err.linePos?.[0]?.line ? err.linePos[0].line + 1 : 1;
      fail(file, line, `frontmatter is not valid YAML: ${err.message.split('\n')[0].replace(/ at line \d+, column \d+:?$/, '')}`);
      continue;
    }
    if (!fm || typeof fm !== 'object' || Array.isArray(fm)) { fail(file, 1, 'frontmatter must be a YAML mapping (key: value lines)'); continue; }
    if (fm.name !== folder) fail(file, lineOf('name'), `name is ${JSON.stringify(fm.name ?? null)} but the folder is "${folder}"; they must match`);
    if (typeof fm.description !== 'string' || !fm.description.trim()) {
      fail(file, lineOf('description'), 'description is missing or empty');
    } else {
      const extra = typeof fm.when_to_use === 'string' ? fm.when_to_use.length : 0;
      const total = fm.description.length + extra;
      if (total > DESCRIPTION_MAX) {
        fail(file, lineOf('description'), `description${extra ? ' + when_to_use' : ''} is ${total} characters; Claude Code cuts it at ${DESCRIPTION_MAX}, so trim ${total - DESCRIPTION_MAX}`);
      }
    }
    if (!problems.some((p) => p.startsWith(`${file}:`))) console.log(`  ${file}: ok`);
  }
}

if (mode === 'links') {
  // A path token: optionally "<skill>/" or "${CLAUDE_SKILL_DIR}/", then
  // references|platforms|scripts|tools|os/..., not part of a longer path (so a workspace
  // path like recorder/scripts/x is left alone). Placeholders (<name>) and
  // globs (*) stop the match, so they are never checked.
  const TOKEN = /(?<![\w./<>{}$-])(?:<skill>\/|"?\$\{?CLAUDE_SKILL_DIR\}?"?\/|\.\/)?((?:references|platforms|scripts|tools|os)\/[\w./-]*[\w-])(?![\w<*{]|\.[*{])/g;
  const LINK = /(?<!!)\[[^\]]*\]\(([^)\s]+)(?:\s+"[^"]*")?\)/g;
  // A `../path` in backticks, and in a tools/ note a bare lowercase `name.md` (another tool note;
  // upper-case names like `AGENTS.md` are files a tool writes).
  const UP = /`((?:\.\.\/)+[\w./-]*[\w-]\.(?:md|mjs|js))`/g;
  const SIBLING = /`([a-z][\w-]*\.md)`/g;
  const mdFiles = execFileSync('git', ['ls-files', 'skills/*/*/*.md', 'skills/*/*/**/*.md'], { cwd: ROOT, encoding: 'utf8' })
    .split('\n').filter((f) => f && !/^skills\/[^/]+\/[^/]+\/kit\//.test(f));
  let checked = 0;
  for (const file of [...new Set(mdFiles)]) {
    const dir = path.dirname(path.join(ROOT, file));
    const skillDir = path.join(ROOT, ...file.split('/').slice(0, 3));
    const isTool = /^skills\/[^/]+\/[^/]+\/tools\//.test(file);
    const lines = fs.readFileSync(path.join(ROOT, file), 'utf8').split('\n');
    let inFence = false;
    lines.forEach((line, i) => {
      if (/^\s*(```|~~~)/.test(line)) inFence = !inFence;
      for (const [, rel] of line.matchAll(TOKEN)) {
        checked++;
        if (!fs.existsSync(path.join(skillDir, rel))) fail(file, i + 1, `names ${rel}, but ${path.relative(ROOT, path.join(skillDir, rel))} does not exist`, rel);
      }
      for (const [, rel] of [...line.matchAll(UP), ...(isTool ? line.matchAll(SIBLING) : [])]) {
        checked++;
        if (!fs.existsSync(path.join(dir, rel))) fail(file, i + 1, `names ${rel}, but ${path.relative(ROOT, path.join(dir, rel))} does not exist`, rel);
      }
      if (inFence) return;
      // A link written inside `inline code` is an example, not a link.
      for (const [, target] of line.replace(/`[^`]*`/g, '').matchAll(LINK)) {
        if (/^([a-z][a-z0-9+.-]*:|#|\/)/i.test(target)) continue; // URLs, anchors, absolute paths
        let rel = target.split('#')[0];
        try { rel = decodeURI(rel); } catch { /* a stray % stays as written */ }
        if (!rel) continue;
        checked++;
        if (!fs.existsSync(path.join(dir, rel))) fail(file, i + 1, `links to ${target}, but ${path.relative(ROOT, path.join(dir, rel))} does not exist`, rel);
      }
    });
  }
  if (problems.length === 0) console.log(`  ${checked} paths and links in ${mdFiles.length} skill Markdown files resolve`);
}

if (mode === 'docs') {
  const plugin = JSON.parse(read('.claude-plugin/plugin.json'));
  const market = JSON.parse(read('.claude-plugin/marketplace.json'));
  const places = [
    ['README.md', read('README.md')],
    ['.claude-plugin/plugin.json description', plugin.description ?? ''],
    ...(market.plugins ?? []).map((p) => [`.claude-plugin/marketplace.json description of plugin "${p.name}"`, p.description ?? '']),
  ];
  for (const file of skillFiles) {
    const name = path.basename(path.dirname(file));
    // The whole name, not part of a longer one (html-plan must not match html-planner).
    const re = new RegExp(`(?<![\\w-])${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\\w-])`);
    for (const [where, text] of places) {
      if (!re.test(text)) fail(file, 0, `${name} is not named in ${where}: add its one-sentence summary there (see AGENTS.md)`, where);
    }
    if (!problems.some((p) => p.startsWith(`${file}:`))) console.log(`  ${name}: in README.md, plugin.json and marketplace.json`);
  }
}

if (mode === 'rules') {
  // A synced copy names its source on line 1 (or line 2, after #!). Its problems are counted at the source.
  const sourceOf = (f) => {
    const [l1 = '', l2 = ''] = read(f).split(/\r?\n/, 2);
    const m = /Synced from (shared\/\S+)/.exec(l1) ?? (l1.startsWith('#!') ? /Synced from (shared\/\S+)/.exec(l2) : null);
    return m ? m[1] : null;
  };
  const src = listFiles('shared/*', 'skills/*')
    .filter((f) => /\.(md|mjs|js|cjs|sh|ps1|py)$/.test(f) && !/^skills\/[^/]+\/[^/]+\/kit\//.test(f))
    .filter((f) => { const s = sourceOf(f); return !s || s === f; });
  const lines = new Map(src.map((f) => [f, read(f).split(/\r?\n/)]));

  // 1. Gates: a skill that installs tools keeps the plan gate and the install gate in its SKILL.md.
  const GATES = [
    { text: '--plan', why: 'check-setup.mjs refuses to run without the plan the user said yes to' },
    { text: '--no-plan', why: 'the only way past the plan gate, and the agent must say why' },
    { text: 'paste each `note:`', why: 'the user sees what, who, license, size and the command before any install' },
    { text: 'wait for a clear yes', why: 'nothing is installed or downloaded without a yes' },
    { text: 'scripts/install.mjs', why: 'installs go through install.mjs, which refuses without --agreed' },
    { text: '## Stops an early yes never skips', why: 'an early yes made an agent run the install note, the download and the edit in one turn' },
  ];
  const has = (f, rel) => fs.existsSync(path.join(ROOT, path.dirname(f), rel));
  for (const f of skillFiles.filter((f) => has(f, 'tools/install.md') && has(f, 'scripts/install.mjs')))
    for (const g of GATES) if (!read(f).includes(g.text)) fail(f, 0, `installs tools, so it must say "${g.text}" (why: ${g.why})`);

  // 2. HyperFrames only through the helpers: they pin one version per job and turn telemetry off.
  const HF = /npx\s+(?:--yes\s+|--no\s+|-y\s+)?(?:--\s+)?hyperframes(?:@[\w.-]+)?(?:\s+(\S+)(?:\s+(\S+))?)?/g;
  const HF_ARGS = /["'`]npx(?:\.cmd)?["'`]\s*,\s*\[?\s*(?:["'`][^"'`]*["'`]\s*,\s*)*?["'`]hyperframes/g;
  const HELPERS = new Set(['hf.mjs', 'install.mjs', 'tools.mjs', 'transcribe.mjs']);
  for (const f of src) {
    if (HELPERS.has(path.basename(f))) continue;
    const md = f.endsWith('.md');
    lines.get(f).forEach((l, i) => {
      for (const m of l.matchAll(HF)) {
        const installs = m[1] === '--version' || (m[1] === 'models' && m[2] === 'install');
        const use = installs ? 'node "<skill>/scripts/install.mjs" ...' : 'node "<skill>/scripts/hf.mjs" ...';
        fail(f, i + 1, `calls HyperFrames straight (${m[0].trim().slice(0, 40)}). Use ${use} instead${md ? '' : ' (or import it)'}.`);
      }
      if (!md) for (const m of l.matchAll(HF_ARGS)) fail(f, i + 1, `starts HyperFrames with npx (${m[0].slice(0, 40)}). Call it through hf.mjs instead.`);
    });
  }

  // 3. A media script reads JSON through readJson: Windows tools write a BOM or UTF-16 that JSON.parse refuses.
  const RAW_JSON = /JSON\.parse\(\s*(?:await\s+)?(?:[\w.]+\.)?(?:readFileSync|readFile)\(/;
  for (const f of src.filter((f) => /^(shared|skills)\/media\//.test(f) && /\.(mjs|js|cjs)$/.test(f) && path.basename(f) !== 'read-json.mjs'))
    lines.get(f).forEach((l, i) => {
      if (RAW_JSON.test(l)) fail(f, i + 1, 'reads JSON with JSON.parse(readFileSync(...)). Use readJson from ./read-json.mjs: it handles a BOM and UTF-16.');
    });

  // 4. Windows PowerShell 5.1: `>` writes UTF-16 and Out-File -Encoding utf8 adds a BOM. A line that gives the
  //    WriteAllText way is the right advice, even when it names the wrong ways to warn about them. `>` counts
  //    only in a powershell block; a bash block may use it.
  const OUT_FILE = /Out-File\b[^`\n]*?-Encoding\s+utf8\b/;
  const REDIRECT = /\s>\s*["']?[\w./\\<>$-]+\.json\b/;
  for (const f of src.filter((f) => f.endsWith('.md'))) {
    let fence = null;
    lines.get(f).forEach((l, i) => {
      const m = /^\s*(```+|~~~+)\s*([\w-]*)/.exec(l);
      if (m) { fence = fence ? null : (m[2] || 'text').toLowerCase(); return; }
      const ps = ['powershell', 'pwsh', 'ps1'].includes(fence);
      if ((OUT_FILE.test(l) || (ps && REDIRECT.test(l))) && !/WriteAllText/.test(l))
        fail(f, i + 1, 'writes a file in a way Windows PowerShell 5.1 breaks (`>` makes UTF-16, Out-File -Encoding utf8 adds a BOM). Give the [IO.File]::WriteAllText way from os/windows.md.');
    });
  }
  if (problems.length === 0) console.log(`  ${src.length} skill and shared files follow the rules`);
}

if (mode === 'encoding') {
  let checked = 0;
  for (const f of listFiles('*.ps1', '*.json')) {
    const b = fs.readFileSync(path.join(ROOT, f));
    const bom = b[0] === 0xef && b[1] === 0xbb && b[2] === 0xbf;
    checked++;
    if (f.endsWith('.json') && bom) fail(f, 1, 'starts with a BOM; JSON readers choke on it. Save it as UTF-8 without a BOM.');
    if (f.endsWith('.ps1') && !bom) {
      const at = b.findIndex((x) => x > 0x7f);
      if (at >= 0) fail(f, b.subarray(0, at).toString('latin1').split('\n').length, 'has non-ASCII text but no UTF-8 BOM, so Windows PowerShell 5.1 misreads it. Save it with a BOM, or use ASCII only.');
    }
  }
  if (problems.length === 0) console.log(`  ${checked} .ps1 and .json files are saved right`);
}

if (problems.length) {
  for (const p of problems) console.error(`❌ ${p}`);
  if (process.env.GITHUB_ACTIONS === 'true')
    for (const w of where) console.log(`::error file=${ghEscape(w.file, true)}${w.line ? `,line=${w.line}` : ''}::${ghEscape(w.msg)}`);
  process.exit(1);
}
console.log(`✅ ${mode}: all ${skillFiles.length} skills pass`);
