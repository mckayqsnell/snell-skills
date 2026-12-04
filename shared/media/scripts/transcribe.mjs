// Synced from shared/media/scripts/transcribe.mjs by pnpm run shared: edit it there.
// Word times for any audio or video file, on this machine, through HyperFrames' transcribe (tools/transcribe.md).
//   import { transcribe } from './transcribe.mjs';
//   transcribe('raw/t1.mov')  ->  [{ text, start, end }, ...] in seconds; transcribe.last = { engine, model }
//   transcribe(file, { tmpDir })  scratch files go in tmpDir (a work folder) instead of the OS temp folder
// Also exports hf(args), which runs any HyperFrames CLI command, and hyperframesStatus(), which checks without downloading.
import './tool-path.mjs'; // Windows: find tools installed a moment ago
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const run = (cmd, args, o = {}) => execFileSync(cmd, args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: 1 << 26, ...o });

// HyperFrames CLI: HYPERFRAMES_CLI is the plugin's scripts/plugin-cli.mjs (what the hyperframes skill runs), else npx.
// download: false never fetches the CLI (npx --no): it fails when the CLI is not downloaded yet.
export function hf(args, o, { download = true } = {}) {
  const cli = process.env.HYPERFRAMES_CLI;
  if (cli) return run(process.execPath, [cli, ...args], o);
  const npxArgs = [download ? '--yes' : '--no', '--', 'hyperframes', ...args];
  if (process.platform !== 'win32') return run('npx', npxArgs, o);
  // On Windows npx is a .cmd that Node only starts through cmd.exe, which would read "&" or "|" in a line's text or a
  // path as shell syntax. Run npm's own npx-cli.js with node instead, and never fall back to a shell.
  const npxCli = winNpxCli();
  if (!npxCli) throw new Error('could not find npm\'s npx-cli.js; reinstall Node LTS, or set HYPERFRAMES_CLI to the hyperframes plugin\'s scripts/plugin-cli.mjs');
  return run(process.execPath, [npxCli, ...npxArgs], o);
}

// npx-cli.js next to node.exe (the Node installer), else next to whichever npx.cmd is on PATH (nvm-windows, Volta, scoop).
export function winNpxCli(exists = fs.existsSync, where = () => run('where', ['npx.cmd'])) {
  const rel = path.join('node_modules', 'npm', 'bin', 'npx-cli.js');
  const dirs = [path.dirname(process.execPath)];
  try { dirs.push(...String(where()).split(/\r?\n/).filter(Boolean).map((p) => path.dirname(p.trim()))); } catch { /* none on PATH */ }
  return dirs.map((d) => path.join(d, rel)).find((p) => exists(p)) || null;
}

// Whether HyperFrames' Parakeet model is downloaded. On Windows it is the only engine that works out of the box:
// whisper.cpp would be built from source there (CMake and Visual Studio's C++ tools).
// A yes is remembered for this process: a long job transcribes many pieces.
let parakeetYes = false;
export function parakeetInstalled() {
  if (parakeetYes) return true;
  try { parakeetYes = JSON.parse(String(hf(['models', 'list', '--json']))).models.some((m) => m.engine === 'parakeet' && m.installed); } catch { return false; }
  return parakeetYes;
}
export const PARAKEET_FIX = 'npx hyperframes models install parakeet   (one time, about 640 MB; ask the user first)';
export const HYPERFRAMES_FIX = 'npx --yes -- hyperframes --version   (downloads the latest HyperFrames CLI, about 30 MB, on first use; ask the user first)';

// What can transcribe here, without downloading anything: the CLI's version (null when it is not downloaded yet) and
// which speech models are installed.
export function hyperframesStatus() {
  const o = { timeout: 60000 };
  let cli = null;
  try { cli = String(hf(['--version'], o, { download: false })).trim().split('\n').pop() || null; } catch { return { cli: null, parakeet: false, whisper: false }; }
  let models = [];
  try { models = JSON.parse(String(hf(['models', 'list', '--json'], o, { download: false }))).models || []; } catch { /* an older CLI */ }
  const has = (engine) => models.some((m) => m.engine === engine && m.installed);
  if (has('parakeet')) parakeetYes = true;
  return { cli, parakeet: has('parakeet'), whisper: has('whisper') };
}

// 16 kHz mono first: what both of HyperFrames' engines want, and a much smaller file.
export function transcribe(file, { tmpDir } = {}) {
  const win = process.platform === 'win32';
  if (win && !parakeetInstalled()) throw new Error(`transcribe needs HyperFrames' Parakeet model on Windows: ${PARAKEET_FIX}`);
  if (tmpDir) fs.mkdirSync(tmpDir, { recursive: true });
  const dir = fs.mkdtempSync(path.join(tmpDir || os.tmpdir(), 'dv-words-'));
  try {
    run('ffmpeg', ['-y', '-loglevel', 'error', '-i', file, '-vn', '-ac', '1', '-ar', '16000', path.join(dir, 'a.wav')]);
    const out = String(hf(['transcribe', 'a.wav', '--json', '-d', '.', ...(win ? ['--engine', 'parakeet'] : [])], { cwd: dir }) || '');
    const done = out.split('\n').filter((l) => l.startsWith('{"ok"')).map((l) => JSON.parse(l)).pop();
    transcribe.last = done ? { engine: done.engine, model: done.model } : {};
    const words = JSON.parse(fs.readFileSync(path.join(dir, 'transcript.json'), 'utf8'));
    return words.map((w) => ({ text: w.text, start: w.start, end: w.end }));
  } catch (e) {
    throw new Error(`transcribe failed (${String(e.stderr || e.message).split('\n').slice(-3).join(' ')}); check HyperFrames' transcribe works`);
  } finally { fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5 }); }
}
