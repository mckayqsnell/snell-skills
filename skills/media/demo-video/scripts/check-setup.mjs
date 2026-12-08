// Synced from shared/media/scripts/check-setup.mjs by pnpm run shared: edit it there.
// Says which OS this is, which os/<file>.md to read, and whether the tools for this job work here.
//   node <skill>/scripts/check-setup.mjs              run from the app's folder (it finds the app's own Playwright):
//                                                     ffmpeg, Playwright and a browser
//   node <skill>/scripts/check-setup.mjs --no-browser footage the user already has (--recorded is the same flag):
//                                                     ffmpeg and the transcriber (Node, HyperFrames, a speech model)
//   add --json for JSON
// It runs only with --plan <file>: the Plan block the agent showed in the chat, saved to a file (PLAN.md). It prints the
// block back, then checks. --no-plan "<why>" skips that; the agent tells the user why. Without either it exits 4.
// A skill with no find-playwright.mjs next to this file always gets the --no-browser check. A browser check starts a
// real headless browser for a second, so "browser ok" means a take can launch. It installs and downloads nothing:
// each missing piece comes with the command that fixes it on this OS, and a ready-made note for the user (what it
// is, who makes it, the license, the size, the exact command): paste it in the chat and wait for a yes first.
import './tool-path.mjs'; // Windows: find tools installed a moment ago
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { readJson } from './read-json.mjs';
import { toolId, installFor, commandText, noteFor } from './tools.mjs';
import { hyperframesStatus, hfVersion, hfUpdate, hfCached, npmView, newerFirst, guiBlocked, hyperframesFix, parakeetFix, WHISPER_NOTE, whisperFix } from './transcribe.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const browserKit = () => import('./find-playwright.mjs');
const hasBrowserKit = fs.existsSync(path.join(here, 'find-playwright.mjs'));
const run = (cmd, args) => {
  try { return execFileSync(cmd, args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], timeout: 20000 }); } catch { return null; }
};

// --- Which machine ---
export function detectOs(env = process.env, platform = process.platform, read = (f) => fs.readFileSync(f, 'utf8')) {
  const tryRead = (f) => { try { return read(f); } catch { return ''; } };
  const info = { platform, arch: os.arch() };
  if (platform === 'darwin') return { ...info, os: 'macos', file: 'os/macos.md', label: `macOS ${run('sw_vers', ['-productVersion'])?.trim() || os.release()}` };
  if (platform === 'win32') {
    // Git Bash sets MSYSTEM. Nothing reliably marks PowerShell (PSModulePath is set everywhere), so only Git Bash is named.
    const shell = env.MSYSTEM ? 'git-bash' : null;
    return { ...info, os: 'windows', file: 'os/windows.md', shell, label: `Windows ${os.release()}${shell ? ' (Git Bash)' : ''}` };
  }
  const rel = Object.fromEntries(tryRead('/etc/os-release').split('\n').map((l) => l.match(/^(\w+)="?([^"]*)"?$/)).filter(Boolean).map((m) => [m[1], m[2]]));
  const wsl = Boolean(env.WSL_DISTRO_NAME) || /microsoft/i.test(tryRead('/proc/version'));
  const container = fs.existsSync('/.dockerenv') || fs.existsSync('/run/.containerenv') || /docker|containerd|kubepods/.test(tryRead('/proc/1/cgroup'));
  const like = `${rel.ID || ''} ${rel.ID_LIKE || ''}`;
  const pkg = /debian|ubuntu/.test(like) ? 'apt' : /fedora|rhel|centos/.test(like) ? 'dnf' : /arch/.test(like) ? 'pacman' : /suse/.test(like) ? 'zypper' : /alpine/.test(like) ? 'apk' : null;
  const where = [wsl && 'WSL', container && 'container'].filter(Boolean).join(', ');
  return { ...info, os: 'linux', file: 'os/linux.md', distro: rel.ID || 'unknown', version: rel.VERSION_ID || '', pkg, wsl, container,
    root: process.getuid?.() === 0, label: `Linux ${rel.PRETTY_NAME || rel.ID || ''} ${os.arch()}${where ? ` (${where})` : ''}`.trim() };
}

// The line that installs a tool after the user's yes (install.mjs runs what scripts/tools.mjs says).
export const installLine = (id) => `node "${path.join(here, 'install.mjs')}" ${id} --agreed`;
// The install line for one piece on this OS.
function fixFor(what, m, pwDir) {
  const sudo = m.root ? '' : 'sudo ';
  if (what === 'ffmpeg') {
    if (m.os === 'macos') return installLine('ffmpeg');
    if (m.os === 'windows') return `${installLine('ffmpeg')}   (no admin needed; the scripts find it right away, no restart)`;
    return { apt: `${sudo}apt-get install -y ffmpeg`, dnf: `${sudo}dnf swap -y ffmpeg-free ffmpeg --allowerasing   (after enabling RPM Fusion free: Fedora's own ffmpeg-free has no libx264)`, pacman: `${sudo}pacman -S ffmpeg`, zypper: `${sudo}zypper install ffmpeg`, apk: `${sudo}apk add ffmpeg` }[m.pkg] || 'install ffmpeg with the system package manager';
  }
  if (what === 'playwright') return installLine('playwright');
  if (what === 'browser') return 'playwright-cli install-browser chromium';
  if (what === 'browser-deps') {
    // Run Playwright's own CLI as root for the libraries only, so the browser stays in the user's cache.
    const cli = pwDir && path.join(pwDir, 'cli.js');
    return cli && fs.existsSync(cli) ? `${sudo}"${process.execPath}" "${cli}" install-deps chromium` : `${sudo}npx playwright install-deps chromium`;
  }
  return null;
}

// The ask for one missing piece, in plain words (tools/install.md), from scripts/tools.mjs: what and why, who makes it,
// the license, the size, why it is safe, and the exact command. The agent pastes it in the chat as it is and waits
// for a yes before running the fix. For an install.mjs line the note names what install.mjs will really run.
export function installNote(name, fix, { later = false, m = detectOs() } = {}) {
  const id = toolId(name);
  if (!id || !fix) return null;
  const f = String(fix);
  let cmd; let person = false;
  if (/install\.mjs" [\w-]+ --agreed/.test(f)) { const e = installFor(id, m.os); cmd = commandText(e, { version: hfVersion() }); person = Boolean(e?.machine); }
  // only a real command can be asked about; a hint like "install the current Node LTS" is not one
  else if (/^(?:sudo |winget |& "|brew |npm |npx |playwright-cli |"|apt|dnf|pacman|zypper|apk )/.test(f)) cmd = f.split(/\s{3,}/)[0].trim(); // a fix line puts its hints after 3 or more spaces
  return cmd ? noteFor(id, cmd, { later, person }) : null;
}

async function checkBrowser() {
  const { loadPlaywright, launchBrowser } = await browserKit();
  let pw;
  try { pw = await loadPlaywright(); } catch { return { ok: false, reason: 'no-playwright' }; }
  let last;
  try {
    // The same order a real take uses, so "browser ok" means a take can launch.
    const { browser: b, channel } = await launchBrowser(pw.chromium, { headless: true });
    const version = b.version();
    await b.close();
    return { ok: true, browser: channel || 'chromium', version, chromiumPath: channel ? null : pw.chromium.executablePath() };
  } catch (e) { last = String(e.message || e); }
  // In Codex's sandbox a launch can fail for the sandbox's sake, not a missing browser: never offer a 150 MB download for it
  if (/Codex's sandbox stops the Chrome app/.test(last) || guiBlocked()) return { ok: false, reason: 'sandbox', detail: `Codex's sandbox blocks the browser here (${last.split('\n')[0].slice(0, 120)})` };
  const reason = /error while loading shared libraries|missing dependencies|Host system is missing/i.test(last) ? 'missing-libs'
    : /Executable doesn't exist|install-browser|playwright install/i.test(last) ? 'not-installed' : 'other';
  const lib = last.match(/(lib[\w.+-]+\.so[\d.]*)/);
  return { ok: false, reason, detail: lib ? lib[1] : last.split('\n')[0].slice(0, 200) };
}

// Node on Windows needs an admin prompt, so the user runs that line (tools/install.md "Run a line yourself").
const NODE_FIX = {
  windows: `${commandText(installFor('node', 'windows'))}   (admin prompt: the user runs it)`,
  macos: installLine('node'),
};
// Node, the HyperFrames CLI and a speech model: what transcribe.mjs needs. Checked without downloading anything.
export function transcriberChecks(m, status = hyperframesStatus(), nodeVersion = process.versions.node) {
  const [maj, min] = nodeVersion.split('.').map(Number);
  const nodeOk = maj > 22 || (maj === 22 && min >= 19);
  const v = status.version || hfVersion();
  const checks = [{ name: 'node', ok: nodeOk, detail: `${nodeVersion}${nodeOk ? '' : ', HyperFrames needs 22.19 or newer'}`, fix: nodeOk ? null : NODE_FIX[m.os] || 'install the current Node LTS (tools/tools.md, Node row)' }];
  checks.push({ name: 'hyperframes', ok: Boolean(status.cli), detail: status.cli ? `CLI ${status.cli}` : `HyperFrames ${v} is not downloaded yet`, fix: status.cli ? null : hyperframesFix(v) });
  // No CLI yet, so the models can't be checked. Still list the model, so the first ask gives the whole download.
  if (!status.cli) {
    checks.push({ name: 'speech model', ok: false, detail: 'not checked yet (needs the CLI first); most likely missing, so plan for Parakeet, about 640 MB, after the CLI', fix: parakeetFix(v) });
    return checks;
  }
  // Windows can only run Parakeet. Elsewhere a downloaded whisper model works too, but with no model at all the first
  // transcribe would download one: that is MISSING, so the agent asks first.
  const win = m.os === 'windows';
  const ok = status.parakeet || (!win && status.whisper);
  const detail = status.parakeet ? 'Parakeet' : win ? 'no Parakeet (the only engine that runs on Windows)' : status.whisper ? 'whisper; Parakeet gives better word times' : WHISPER_NOTE;
  checks.push({ name: 'speech model', ok, detail, fix: ok ? null : win ? parakeetFix(v) : whisperFix(v) });
  return checks;
}

// Updates for tools that are already here: [{ tool, have, latest }]. A tool that is here is used as it is, with no ask.
// A newer version is only offered, once (tools/install.md "Updates"). Each lookup is quick and skipped when offline.
export function updateChecks(m, { pwVersion = null, hf = hfUpdate, view = npmView, sh = run } = {}) {
  const out = [];
  const h = hf();
  if (h) out.push({ tool: 'hyperframes', ...h });
  if (pwVersion) {
    const cli = (() => { try { return JSON.parse(sh('npm', ['ls', '-g', '@playwright/cli', '--json', '--depth=0']) || '{}').dependencies?.['@playwright/cli']?.version; } catch { return null; } })();
    const latest = cli && view('@playwright/cli');
    if (latest && newerFirst(latest, cli) < 0) out.push({ tool: 'playwright', have: cli, latest });
  }
  if (m.os === 'macos') {
    let list = [];
    // HOMEBREW_NO_AUTO_UPDATE: brew would refresh its index first (10 s or more); a day-old index is fine for an offer
    process.env.HOMEBREW_NO_AUTO_UPDATE ??= '1';
    try { list = JSON.parse(sh('brew', ['outdated', '--json=v2', '--formula']) || '{}').formulae || []; } catch { /* no brew */ }
    for (const f of list) if (['ffmpeg', 'node', 'uv'].includes(f.name)) out.push({ tool: f.name, have: (f.installed_versions || []).pop(), latest: f.current_version });
  }
  return out;
}

// In Codex's sandbox HyperFrames can look missing when it is here: the sandbox hides npm's cache from npx. Then it is
// not an install: the commands run outside the sandbox.
export const SANDBOX_FIX = 'ask the user to let check-setup.mjs and the job\'s scripts run outside the sandbox (they approve full access). It is installed: never download a browser for it, not even into the work folder (no playwright-cli install-browser)';
function sandboxed(c) {
  if (c.ok || !process.env.CODEX_SANDBOX) return false;
  return (c.name === 'hyperframes' && hfCached().length > 0) || (c.name === 'browser' && /sandbox/.test(c.detail));
}
const withNotes = (r) => {
  for (const c of r.checks) {
    if (sandboxed(c)) { c.detail = `${c.detail} (Codex's sandbox hides it; it is here)`; c.fix = SANDBOX_FIX; continue; }
    if (!c.ok) c.note = installNote(c.name, c.fix, { later: c.later });
  }
  r.updates = process.env.SKILLS_NO_UPDATE_CHECK ? [] : updateChecks(r.machine, { pwVersion: r.playwright });
  return r;
};

export async function checkSetup({ noBrowser = false, recorded = false } = {}) {
  noBrowser ||= recorded || !hasBrowserKit;
  const m = detectOs();
  const checks = [];
  // Playwright ships no browsers for musl (Alpine), so nothing below can work there.
  if (!noBrowser && m.os === 'linux' && m.pkg === 'apk') checks.push({ name: 'linux-libc', ok: false, detail: 'Alpine (musl): Playwright has no browsers for it', fix: 'use a Debian or Ubuntu machine or image' });
  const ff = run('ffmpeg', ['-hide_banner', '-version']);
  const fp = run('ffprobe', ['-hide_banner', '-version']);
  // The scripts encode with libx264; some builds (Fedora's ffmpeg-free) leave it out.
  const x264 = ff && /libx264/.test(run('ffmpeg', ['-hide_banner', '-encoders']) || '');
  const ffDetail = !ff ? 'not on PATH' : !fp ? 'ffprobe not on PATH' : !x264 ? `${ff.split('\n')[0]}, but no libx264 encoder` : ff.split('\n')[0];
  checks.push({ name: 'ffmpeg', ok: Boolean(ff && fp && x264), detail: ffDetail, fix: ff && fp && x264 ? null : fixFor('ffmpeg', m) });
  if (noBrowser) {
    checks.push(...transcriberChecks(m));
    return withNotes({ machine: m, read: m.file, path: 'no-browser', hyperframes: hfVersion(), ready: checks.every((c) => c.ok), fullModeReady: checks.every((c) => c.ok), checks });
  }
  const { findPlaywright } = await browserKit();
  const pwDir = findPlaywright();
  let pwVersion = null;
  if (pwDir) { pwVersion = readJson(path.join(pwDir, 'package.json'), {}).version || null; }
  checks.push({ name: 'playwright', ok: Boolean(pwVersion), detail: pwVersion ? `${pwVersion} at ${pwDir}` : 'not found', fix: pwVersion ? null : fixFor('playwright', m) });
  // Quick mode draws its cursor and cards with page.screencast.showActions/showChapter, new in Playwright 1.64.
  const quickOk = pwVersion && Number(pwVersion.split('.')[0]) * 1000 + Number(pwVersion.split('.')[1]) >= 1064;
  if (pwVersion) {
    const b = await checkBrowser();
    const fix = b.ok ? null : b.reason === 'sandbox' ? SANDBOX_FIX : b.reason === 'missing-libs' ? fixFor('browser-deps', m, pwDir) : fixFor('browser', m);
    // playwright-cli open uses Chrome unless told: with no Chrome it fails, so name the browser that works
    const flag = b.ok && b.browser !== 'chrome' ? `; open it with playwright-cli open --browser=${b.browser}` : '';
    checks.push({ name: 'browser', ok: b.ok, detail: b.ok ? `${b.browser} ${b.version}${flag}` : `${b.reason}: ${b.detail}`, fix, chromiumPath: b.chromiumPath, ...(flag ? { open: `--browser=${b.browser}` } : {}) });
    // HyperFrames downloads its own Chrome, but Google ships none for Linux on ARM: point it at Playwright's.
    if (b.ok && m.os === 'linux' && m.arch === 'arm64') {
      const set = process.env.HYPERFRAMES_BROWSER_PATH;
      const ok = Boolean(set && fs.existsSync(set));
      // Only Full mode (HyperFrames) needs it, so it never blocks "ready".
      checks.push({ name: 'hyperframes-browser', fullOnly: true, ok, detail: set ? `${set}${ok ? '' : ' (no such file)'}` : 'not set (no Chrome download for Linux on ARM)', fix: ok ? null : `export HYPERFRAMES_BROWSER_PATH="${b.chromiumPath}"` });
    }
  }
  // Full mode renders with HyperFrames: ask for it now, with what it fetches later, not halfway through the job.
  // Quick mode never needs it, so it never blocks "ready".
  const hfs = hyperframesStatus();
  checks.push({ name: 'hyperframes', fullOnly: true, ok: Boolean(hfs.cli), detail: hfs.cli ? `CLI ${hfs.cli}` : `HyperFrames ${hfVersion()} is not downloaded yet`, fix: hfs.cli ? null : hyperframesFix(), later: true });
  return withNotes({ machine: m, read: m.file, alsoRead: 'os/browser.md', path: 'app', playwright: pwVersion, quickMode: Boolean(quickOk), hyperframes: hfVersion(),
    ready: checks.every((c) => c.ok || c.fullOnly), fullModeReady: checks.every((c) => c.ok), checks });
}

// The plan gate: the Plan block must be in a file first (a line starting with **Plan**, then 3 or more numbered lines),
// so the agent writes it before any check. Returns { ok, plan } or { ok: false, why }.
export const NO_PLAN = 4;
export function planGate(argv, read = (f) => fs.readFileSync(f, 'utf8')) {
  const at = (flag) => { const i = argv.indexOf(flag); return i < 0 ? null : argv[i + 1] && !argv[i + 1].startsWith('--') ? argv[i + 1] : ''; };
  const how = 'Write the Plan block in the chat (SKILL.md "Before any tool call"), save it to PLAN.md in this folder with your file tool (or [IO.File]::WriteAllText on Windows), then run this again with --plan PLAN.md.';
  const skip = at('--no-plan');
  if (skip !== null) return skip ? { ok: true, skipped: skip } : { ok: false, why: '--no-plan needs the reason in quotes, and you tell the user that reason.' };
  const file = at('--plan');
  if (file === null) return { ok: false, why: `no plan yet. ${how}` };
  let text;
  try { text = read(file).replace(/^\uFEFF/, ''); } catch { return { ok: false, why: `no plan file at ${file || '(none given)'}. ${how}` }; }
  const lines = text.split(/\r?\n/).map((l) => l.replace(/^\s*>\s?/, '').trim());
  const head = lines.findIndex((l) => /^\*\*Plan\*\*/.test(l));
  const steps = head < 0 ? 0 : lines.slice(head + 1).filter((l) => /^\d+[.)]\s+\S/.test(l)).length;
  if (head < 0 || steps < 3) return { ok: false, why: `${file} is not a Plan block: it needs a line starting with **Plan**, then at least 3 numbered lines (1. 2. 3.). ${how}` };
  return { ok: true, plan: lines.slice(head).join('\n').trim() };
}

if (process.argv[1] && import.meta.url === pathToFileURL(fs.realpathSync(process.argv[1])).href) {
  const gate = planGate(process.argv.slice(2));
  if (!gate.ok) { console.error(`check-setup: refusing to run: ${gate.why}`); process.exit(NO_PLAN); }
  // with --json the plan goes to stderr, so stdout stays JSON
  const say = process.argv.includes('--json') ? console.error : console.log;
  if (gate.plan) say(`Show this plan in the chat now, word for word, if you have not:\n\n${gate.plan}\n`);
  else say(`plan: skipped (--no-plan). Tell the user why: ${gate.skipped}`);
  const r = await checkSetup({ noBrowser: ['--no-browser', '--recorded'].some((f) => process.argv.includes(f)) });
  if (process.argv.includes('--json')) { console.log(JSON.stringify(r, null, 1)); } else {
    console.log(`os: ${r.machine.os} — ${r.machine.label}`);
    console.log(`path: ${r.path === 'no-browser' ? 'recorded footage (ffmpeg and the transcriber; no Playwright or browser)' : 'records an app (ffmpeg, Playwright and a browser)'}`);
    console.log(`read: ${path.join(path.dirname(here), r.read)}`);
    if (r.alsoRead) console.log(`also read: ${path.join(path.dirname(here), r.alsoRead)}`);
    if (r.hyperframes && r.hyperframes !== 'latest') console.log(`hyperframes version for this job: ${r.hyperframes} (run HyperFrames through scripts/hf.mjs: tools/hyperframes.md)`);
    for (const c of r.checks) console.log(`${c.ok ? 'ok  ' : c.fullOnly ? 'FULL MODE NEEDS' : 'MISSING'} ${c.name}: ${c.detail}${c.fix ? `\n        fix: ${c.fix}` : ''}${c.note ? `\n        note: ${c.note}` : ''}`);
    for (const u of r.updates) console.log(`update ${u.tool}: ${u.have} is here, ${u.latest} is out. Offer it once, in the same message as the plan. If yes: node "${path.join(here, 'install.mjs')}" ${u.tool} --update (it prints the note). If no or no answer: use ${u.have}.`);
    if (r.path === 'app' && r.playwright && !r.quickMode) console.log(`QUICK MODE NEEDS playwright 1.64 or newer (this is ${r.playwright}); Full mode is fine`);
    console.log('Every "ok" tool is used as it is: never ask about it.');
    console.log(r.ready ? `ready: yes${r.fullModeReady ? '' : ' (Full mode also needs the line marked FULL MODE NEEDS: paste its note and ask first)'}` : 'ready: no. Before the first install or download: paste each "note:" above into the chat as it is, then wait for a clear yes before you run its fix. A yes given earlier does not skip this. Never say you gave a note you did not (tools/install.md).');
  }
}
