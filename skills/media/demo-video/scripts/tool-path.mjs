// On Windows, a tool installed a moment ago is not on this process's PATH yet: winget and the Node installer change
// PATH only for terminals opened after them. This adds the folders they install to, so ffmpeg, ffprobe and
// playwright-cli work right after install, with no restart. It appends, so what is already on PATH wins.
// Import it for its effect, before anything runs a tool:  import './tool-path.mjs';
import fs from 'node:fs';
import path from 'node:path';

export function extraDirs(env = process.env, exists = fs.existsSync, list = fs.readdirSync) {
  const dirs = [];
  if (env.LOCALAPPDATA) {
    dirs.push(path.join(env.LOCALAPPDATA, 'Microsoft', 'WinGet', 'Links')); // winget, user scope
    // A gyan.dev ffmpeg zip unzipped by hand into %LOCALAPPDATA%\ffmpeg: its bin folder, or one folder down.
    const ff = path.join(env.LOCALAPPDATA, 'ffmpeg');
    dirs.push(path.join(ff, 'bin'));
    try { for (const d of list(ff)) dirs.push(path.join(ff, d, 'bin')); } catch { /* not there */ }
  }
  if (env.ProgramFiles) dirs.push(path.join(env.ProgramFiles, 'WinGet', 'Links'), path.join(env.ProgramFiles, 'nodejs'));
  if (env.APPDATA) dirs.push(path.join(env.APPDATA, 'npm')); // npm install -g
  return dirs.filter((d) => exists(d));
}

export function withExtraDirs(current = '', dirs = []) {
  const have = new Set(current.split(';').filter(Boolean).map((d) => d.toLowerCase()));
  const add = dirs.filter((d) => !have.has(d.toLowerCase()));
  return add.length ? [current, ...add].filter(Boolean).join(';') : current;
}

if (process.platform === 'win32') process.env.PATH = withExtraDirs(process.env.PATH, extraDirs());
