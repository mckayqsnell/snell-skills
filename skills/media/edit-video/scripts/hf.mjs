// Synced from shared/media/scripts/hf.mjs by pnpm run shared: edit it there.
// Runs one HyperFrames CLI command with the job's version. Use it for every HyperFrames line (tools/hyperframes.md).
//   node "<skill>/scripts/hf.mjs" <hyperframes args...> [--save-output <file>]
//   node "<skill>/scripts/hf.mjs" check --json --save-output review/check.json
// - The version: it walks up from this folder to the job's record (demo-video.json, or edit-video's manifest.json)
//   and uses the version saved there. A record with none gets the newest saved in it, so every later call matches.
// - It never downloads. When that version is not downloaded yet it stops with exit code 3 and says so. The download
//   is asked first: node "<skill>/scripts/install.mjs" hyperframes (tools/install.md).
// - Telemetry is off. Its messages show as they come. Its exit code is this script's exit code.
// - --save-output writes what it prints to that file as UTF-8 with no BOM (on every shell, Windows PowerShell 5.1
//   too), instead of "> file".
// This is a starting point: if HyperFrames changes, fix the copy the run uses, never the skill's own.
import './tool-path.mjs'; // Windows: find tools installed a moment ago
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import { hfCommand, pinHyperframes, NO_TELEMETRY, NEEDS_DOWNLOAD, hyperframesFix, sandboxBrowserEnv } from './transcribe.mjs';
import { readJson, writeJson, writeAtomic } from './read-json.mjs';

// The job's record above dir: demo-video.json, or a manifest.json that preflight.mjs wrote (it has "sources").
export function findRecord(dir = process.cwd()) {
  for (let d = path.resolve(dir); ; d = path.dirname(d)) {
    const dv = path.join(d, 'demo-video.json');
    if (fs.existsSync(dv)) return dv;
    const m = path.join(d, 'manifest.json');
    if (fs.existsSync(m) && Array.isArray(readJson(m, {}).sources)) return m;
    if (path.dirname(d) === d) return null;
  }
}

// The version for this call: the record's, else the newest, saved into the record. { version, record, saved }.
export function jobVersion(dir = process.cwd(), { env = process.env, view } = {}) {
  const record = findRecord(dir);
  const data = record ? readJson(record) : null;
  const version = pinHyperframes(data?.hyperframes, { env, ...(view ? { view } : {}) });
  let saved = false;
  if (record && version && data.hyperframes !== version) { writeJson(record, { ...data, hyperframes: version }); saved = true; }
  return { version, record, saved };
}

// Takes --save-output <file> out of the arguments; the rest go to HyperFrames as they are.
export function splitArgs(argv) {
  const rest = []; let save = null;
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--save-output') {
      save = argv[++i];
      if (!save || save.startsWith('-')) throw new Error('--save-output needs a file');
    } else rest.push(argv[i]);
  }
  return { args: rest, save };
}

const MISSING = /npx canceled due to missing packages/i;

async function main() {
  let a;
  try { a = splitArgs(process.argv.slice(2)); } catch (e) { console.error(`hf: ${e.message}`); process.exit(1); }
  if (!a.args.length) { console.error('usage: node hf.mjs <hyperframes args...> [--save-output <file>]'); process.exit(1); }
  const { version, record, saved } = jobVersion();
  if (!record) console.error(`hf: no demo-video.json or manifest.json above this folder, so hyperframes@${version || 'latest'} is not saved for the job`);
  else if (saved) console.error(`hf: hyperframes@${version} saved in ${record} for the whole job`);
  const [cmd, list] = hfCommand(a.args, { download: false, version: version || undefined });
  const child = spawn(cmd, list, { stdio: ['inherit', a.save ? 'pipe' : 'inherit', 'pipe'], env: { ...process.env, ...sandboxBrowserEnv(), ...NO_TELEMETRY }, windowsHide: true });
  const out = []; let tail = '';
  child.stdout?.on('data', (b) => out.push(b));
  child.stderr.on('data', (b) => { process.stderr.write(b); tail = (tail + b.toString()).slice(-4000); });
  child.on('error', (e) => { console.error(`hf: could not start HyperFrames (${e.message})`); process.exit(1); });
  child.on('close', (code, signal) => {
    if (code !== 0 && MISSING.test(tail)) {
      console.error(`hf: HyperFrames ${version || 'latest'} is not downloaded yet (about 30 MB). Ask the user first (tools/install.md). After a clear yes, run: ${hyperframesFix(version || undefined)}`);
      process.exit(NEEDS_DOWNLOAD);
    }
    if (a.save) { writeAtomic(path.resolve(a.save), Buffer.concat(out).toString('utf8')); console.error(`hf: saved the output in ${a.save}`); }
    process.exit(code ?? (signal ? 1 : 0));
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(fs.realpathSync(process.argv[1])).href) main();
