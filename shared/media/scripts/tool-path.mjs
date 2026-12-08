// Synced from shared/media/scripts/tool-path.mjs by pnpm run shared: edit it there.
// On Windows, a tool installed a moment ago is not on this process's PATH yet: winget and the Node installer change
// PATH only for programs started after them. This reads the PATH Windows has now (the registry, what a new terminal
// would get) and adds the folders those installers use, so ffmpeg, ffprobe and playwright-cli work right after an
// install, with no restart. It also adds the places a tool is often installed without being on any PATH: Node
// unzipped into %LOCALAPPDATA%\nodejs (or Programs\nodejs), and winget's own folder (WindowsApps), which a service
// account or Windows Server often leaves off PATH. It appends, so what is already on PATH wins.
// Import it for its effect, before anything runs a tool:  import './tool-path.mjs';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

// The PATH the agent's own shell has: this process's PATH before the additions at the end of this file.
export const SHELL_PATH = process.env.PATH || '';

export function extraDirs(env = process.env, exists = fs.existsSync, list = fs.readdirSync) {
  const dirs = [];
  if (env.LOCALAPPDATA) {
    dirs.push(path.join(env.LOCALAPPDATA, 'Microsoft', 'WinGet', 'Links')); // winget, when it may make links
    dirs.push(path.join(env.LOCALAPPDATA, 'Microsoft', 'WindowsApps')); // winget.exe itself
    // Node from the zip, unzipped by hand: the folder itself, or the one folder the zip makes (node-v24.x-win-x64)
    for (const nd of [path.join(env.LOCALAPPDATA, 'nodejs'), path.join(env.LOCALAPPDATA, 'Programs', 'nodejs')]) {
      dirs.push(nd);
      try { for (const d of list(nd)) if (/^node-v\d/i.test(d)) dirs.push(path.join(nd, d)); } catch { /* not there */ }
    }
    // Without admin or Developer Mode winget can't make that link: it puts the package's own folder on the user PATH.
    const pkgs = path.join(env.LOCALAPPDATA, 'Microsoft', 'WinGet', 'Packages');
    try {
      for (const p of list(pkgs)) if (/^Gyan\.FFmpeg/i.test(p)) for (const b of list(path.join(pkgs, p))) dirs.push(path.join(pkgs, p, b, 'bin'));
    } catch { /* no winget packages */ }
    // A gyan.dev ffmpeg zip unzipped by hand into %LOCALAPPDATA%\ffmpeg: its bin folder, or one folder down.
    const ff = path.join(env.LOCALAPPDATA, 'ffmpeg');
    dirs.push(path.join(ff, 'bin'));
    try { for (const d of list(ff)) dirs.push(path.join(ff, d, 'bin')); } catch { /* not there */ }
  }
  if (env.ProgramFiles) dirs.push(path.join(env.ProgramFiles, 'WinGet', 'Links'), path.join(env.ProgramFiles, 'nodejs'));
  if (env.APPDATA) dirs.push(path.join(env.APPDATA, 'npm')); // npm install -g
  return dirs.filter((d) => exists(d));
}

// Where a tool already is on this Windows machine, or null: so a tool that is there is never installed again.
//   node -e "import('<skill>/scripts/tool-path.mjs').then(m => console.log(m.findTool('node.exe')))"
export function findTool(exe, env = process.env, exists = fs.existsSync, list = fs.readdirSync) {
  const dirs = [...String(env.PATH || '').split(';').filter(Boolean), ...extraDirs(env, exists, list)];
  for (const d of dirs) { const p = path.join(d, exe); if (exists(p)) return p; }
  return null;
}

// How to name a Windows program in a line for the agent's PowerShell: the bare name when that shell finds it, else
// PowerShell's call operator with the full path (winget is often only in WindowsApps, off PATH).
export function shellExe(exe, { env = process.env, shellPath = SHELL_PATH, exists = fs.existsSync, list = fs.readdirSync } = {}) {
  const file = /\.exe$/i.test(exe) ? exe : `${exe}.exe`;
  const name = file.replace(/\.exe$/i, '');
  if (shellPath.split(';').filter(Boolean).some((d) => exists(path.join(d, file)))) return name;
  const full = findTool(file, { ...env, PATH: shellPath }, exists, list);
  return full ? `& "${full}"` : name;
}

// The user and machine PATH as Windows has them now, with %VARS% expanded.
export function registryPath(env = process.env, query = (key) => execFileSync('reg', ['query', key, '/v', 'Path'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] })) {
  const out = [];
  for (const key of ['HKCU\\Environment', 'HKLM\\SYSTEM\\CurrentControlSet\\Control\\Session Manager\\Environment']) {
    let text = '';
    try { text = query(key); } catch { continue; } // no such value
    const m = text.match(/^\s*Path\s+REG_(?:EXPAND_)?SZ\s+(.*)$/mi);
    if (m) out.push(...m[1].trim().split(';').filter(Boolean).map((p) => p.replace(/%([^%]+)%/g, (all, k) => env[k] ?? all)));
  }
  return out;
}

export function withExtraDirs(current = '', dirs = []) {
  const have = new Set(current.split(';').filter(Boolean).map((d) => d.toLowerCase()));
  const add = dirs.filter((d) => !have.has(d.toLowerCase()));
  return add.length ? [current, ...add].filter(Boolean).join(';') : current;
}

if (process.platform === 'win32') process.env.PATH = withExtraDirs(process.env.PATH, [...registryPath().filter((p) => fs.existsSync(p)), ...extraDirs()]);
