// Finds a Playwright install without hard-coded paths, in this order:
//   1. PLAYWRIGHT_CORE (a path to a playwright-core or playwright package folder)
//   2. the app's own copy (APP_DIR, else "app" in a demo-video workspace's demo-video.json, else the current folder)
//   3. the playwright-core that ships inside the global `playwright-cli`
// Prints the folder when run directly: node find-playwright.mjs
import './tool-path.mjs'; // Windows: find tools installed a moment ago
import fs from 'node:fs';
import path from 'node:path';
import { readJson } from './read-json.mjs';
import { execFileSync, execSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import { guiBlocked, headlessShell } from './transcribe.mjs';

// Resolves a package's folder; some packages don't export package.json, so walk up from the main file.
function tryResolve(fromFile, name) {
  let main;
  try { main = createRequire(fromFile).resolve(name); } catch { return null; }
  for (let d = path.dirname(main); d !== path.dirname(d); d = path.dirname(d)) {
    const pj = path.join(d, 'package.json');
    if (fs.existsSync(pj) && readJson(pj, {}).name === name) return d;
  }
  return null;
}

const WIN = process.platform === 'win32';

// Where the playwright-cli command lives: `where` on Windows (no `sh` there), `command -v` elsewhere.
function cliBin() {
  let out;
  try {
    out = WIN
      ? execFileSync('where', ['playwright-cli'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] })
      : execFileSync('sh', ['-c', 'command -v playwright-cli'], { encoding: 'utf8' });
  } catch { return null; }
  const lines = out.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  // Windows lists the extensionless sh shim and the .cmd shim; the .cmd one is the one Windows runs.
  return (WIN && lines.find((l) => /\.cmd$/i.test(l))) || lines[0] || null;
}

// The .js file a shim starts. npm on macOS/Linux links straight to it; pnpm writes a sh shim ("$basedir/…" or "$basedir_abs/…");
// npm and pnpm on Windows write a .cmd shim ("%dp0%\…" or "%~dp0\…").
export function shimTarget(shimPath, text) {
  // Newer pnpm also writes the target as a comment: "# cmd-shim-target=../.pnpm/…/playwright-cli.js".
  const m = text.match(/^# cmd-shim-target=(.*@playwright[\\/]cli[\\/].*\.js)\s*$/m)
    || text.match(/"\$basedir(?:_abs)?\/([^"]*@playwright\/cli\/[^"]*\.js)"/)
    || text.match(/"%~?dp0%?\\?([^"]*@playwright[\\/]cli[\\/][^"]*\.js)"/i);
  return m ? path.resolve(path.dirname(shimPath), m[1].split(/[\\/]/).join(path.sep)) : null;
}

// Last resort: the global npm folder. execSync goes through the shell, which Windows needs for npm.cmd.
function fromNpmRoot() {
  let root;
  try { root = execSync('npm root -g', { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim(); } catch { return null; }
  const pj = path.join(root, '@playwright', 'cli', 'package.json');
  return fs.existsSync(pj) ? tryResolve(pj, 'playwright-core') : null;
}

function fromCli() {
  try {
    const bin = cliBin();
    let target = bin && fs.realpathSync(bin);
    if (target && !target.endsWith('.js')) target = shimTarget(target, fs.readFileSync(target, 'utf8'));
    // pnpm links the package in from its store; resolve from the real file so its own node_modules is found.
    const hit = target && fs.existsSync(target) && tryResolve(fs.realpathSync(target), 'playwright-core');
    if (hit) return hit;
  } catch { /* fall through to npm's global folder */ }
  return fromNpmRoot();
}

export function findPlaywright() {
  if (process.env.PLAYWRIGHT_CORE) return process.env.PLAYWRIGHT_CORE;
  let appDir = process.env.APP_DIR;
  for (const d of [process.cwd(), path.dirname(process.cwd())]) {
    const cfg = path.join(d, 'demo-video.json');
    if (!appDir && fs.existsSync(cfg)) appDir = readJson(cfg).app;
  }
  for (const dir of [appDir, process.cwd()].filter(Boolean)) {
    const pj = path.join(path.resolve(dir), 'package.json');
    const hit = tryResolve(pj, 'playwright') || tryResolve(pj, 'playwright-core');
    if (hit) return hit;
  }
  return fromCli();
}

export async function loadPlaywright() {
  const dir = findPlaywright();
  if (!dir) {
    throw new Error('No Playwright found. Set PLAYWRIGHT_CORE, run from an app that has playwright installed, '
      + 'or install @playwright/cli globally (ask the user first).');
  }
  const mod = await import(pathToFileURL(createRequire(path.join(dir, 'package.json')).resolve(path.basename(dir) === 'playwright' ? 'playwright' : 'playwright-core')).href);
  return mod.default?.chromium ? mod.default : mod;
}

if (process.argv[1] && import.meta.url === pathToFileURL(fs.realpathSync(process.argv[1])).href) {
  const dir = findPlaywright();
  if (!dir) { console.error('not found'); process.exit(1); }
  const { version } = readJson(path.join(dir, 'package.json'));
  console.log(`${dir} (${version})`);
}

// The one browser order every script uses: Chrome if it is installed, then Edge (always there on Windows; Windows
// Server and some work laptops have no Chrome), then Playwright's own Chromium (the only one on Linux on ARM). It moves on only when a browser is not installed; any
// other error (a crash, a bad flag, missing libraries) is the real problem, so it is thrown as it is.
export const SANDBOX_NO_BROWSER = 'Codex\'s sandbox stops the Chrome app from starting (it crashes, and macOS shows "quit unexpectedly"), and there is no headless browser here. Run this step outside the sandbox: ask the user to approve running it with full access.';
export async function launchBrowser(chromium, { channel = 'chrome', ...opts } = {}) {
  // In Codex's macOS sandbox only a headless shell starts; the Chrome or Edge app would crash with a dialog.
  if (guiBlocked()) {
    const shell = headlessShell();
    if (!shell) throw new Error(SANDBOX_NO_BROWSER);
    return { browser: await chromium.launch({ ...opts, headless: true, executablePath: shell }), channel: null };
  }
  for (const ch of [...new Set([channel, 'msedge'])]) {
    try { return { browser: await chromium.launch({ ...opts, channel: ch }), channel: ch }; } catch (e) {
      if (!/distribution '[^']+' is not found|Executable doesn't exist/i.test(String(e.message || e))) throw e;
    }
  }
  return { browser: await chromium.launch(opts), channel: null };
}
