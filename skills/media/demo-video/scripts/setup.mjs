// Makes a video workspace and copies this skill's scripts into it.
// Creates the workspace with recorder/ (the scripts), assets/ (demo-kit.js, scene.css), raw/, review/ and renders/.
// Run with --help for the usage (USAGE below).
// demo-video.json records the app folder and the HyperFrames version for the whole job (tools/hyperframes.md).
// It copies the plan (--plan <file>, or PLAN.md in the current folder) to <workspace>/PLAN.md.
// Run it again after a plugin update: it refreshes each copy you have not edited to the new version (it keeps a hash
// of what it copied in recorder/.copied.json) and keeps, and names, each copy you edited.
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { cloudFolder } from './cloud.mjs';
import { pinHyperframes } from './transcribe.mjs';
import { readJson } from './read-json.mjs';

export const USAGE = `usage:
  node setup.mjs <app-folder> [--name <name>] [--print-path]
      The workspace goes NEXT TO the app folder (even a plain HTML one): <parent>/<app>-demo-video,
      or <parent>/<name>. "setup.mjs <app-folder> <name>" is the same as --name <name>.
  node setup.mjs --workspace <folder> [<app-folder>] [--print-path]
      The workspace IS <folder>, exactly (made if missing). Use it for a hosted app with no code here,
      or when the user names the folder. Never add a name to it: nothing is nested inside.
      It must be new, empty, or an earlier workspace (it has demo-video.json).
  node setup.mjs <folder> <name>   (a folder that is not an app) the same as --workspace <folder>/<name>
  --plan <file>  the plan file check-setup.mjs read; copied to <workspace>/PLAN.md
                 (with no --plan, PLAN.md in the current folder is copied, if there is one)
  --print-path   only print the workspace path; make nothing
  --help, -h     print this and make nothing`;

// An app folder has a package.json, a .git, or an .html file (a plain HTML app).
export const isAppFolder = (dir) => fs.existsSync(path.join(dir, 'package.json')) || fs.existsSync(path.join(dir, '.git'))
  || (() => { try { return fs.readdirSync(dir).some((f) => /\.html?$/i.test(f)); } catch { return false; } })();
// next to the app's folder, never inside it
export const workspacePath = (app, name) => path.join(path.dirname(app), name || `${path.basename(app)}-demo-video`);

// PowerShell passes a leading ~ to programs as it is.
const expand = (p) => path.resolve(p.replace(/^~(?=$|[\\/])/, os.homedir()));

// Reads the arguments. Throws an Error with a plain message on anything it does not understand.
export function parseArgs(argv) {
  const o = { help: false, printOnly: false, app: null, name: null, workspace: null, plan: null };
  if (argv.includes('--help') || argv.includes('-h')) return { ...o, help: true };
  const pos = [];
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    const value = () => {
      const v = argv[++i];
      if (v === undefined || v.startsWith('-')) throw new Error(`${a} needs a value`);
      return v;
    };
    if (a === '--print-path') o.printOnly = true;
    else if (a === '--name') o.name = value();
    else if (a === '--workspace') o.workspace = value();
    else if (a === '--plan') o.plan = expand(value());
    else if (a.startsWith('-')) throw new Error(`unknown option: ${a}`);
    else pos.push(a);
  }
  if (pos.length > 2) throw new Error(`one app folder only, got: ${pos.join(' ')}. A name goes after --name; an exact folder after --workspace.`);
  // The older form: <app-folder> <name>. For a folder that is not an app (a hosted app), the workspace goes inside it.
  if (pos.length === 2) {
    if (o.name || o.workspace) throw new Error(`a second folder name (${pos[1]}) and --name or --workspace: use one`);
    if (isAppFolder(expand(pos[0]))) o.name = pos[1];
    else { o.workspace = path.join(pos[0], pos[1]); pos.length = 0; }
  }
  if (o.name && o.workspace) throw new Error('use --name (next to the app) or --workspace (that exact folder), not both');
  if (o.name && /[\\/]/.test(o.name)) throw new Error(`--name is a folder name, not a path: ${o.name}. For an exact folder use --workspace.`);
  if (o.name === '.' || o.name === '..') throw new Error(`--name needs a real folder name, not ${o.name}`);
  if (pos[0]) o.app = expand(pos[0]);
  if (o.workspace) o.workspace = expand(o.workspace);
  if (!o.app && !o.workspace) throw new Error('give the app folder, or --workspace <folder>');
  if (o.workspace) checkWorkspace(o.workspace, o.app);
  return o;
}

// The app another job's demo-video.json in ws names, when it is not this app; else null.
const same = (a, b) => { const r = (p) => { try { return fs.realpathSync.native(p); } catch { return path.resolve(p); } }; const x = r(a); const y = r(b); return process.platform === 'win32' ? x.toLowerCase() === y.toLowerCase() : x === y; };
export function otherApp(ws, app) {
  const was = readJson(path.join(ws, 'demo-video.json'), {}).app;
  return was && app && !same(was, app) ? was : null;
}

// A --workspace folder must be new, empty, or an earlier workspace (it has demo-video.json), and never the app itself:
// setup would mix its folders and package.json into the user's files.
const real = (p) => { try { return fs.realpathSync(p); } catch { return path.resolve(p); } };
export function checkWorkspace(ws, app) {
  if (app && real(ws) === real(app)) throw new Error(`--workspace is the app folder itself (${ws}). Pick a folder next to it, like ${workspacePath(app)}`);
  let files;
  try { files = fs.readdirSync(ws).filter((f) => !/^(\.DS_Store|desktop\.ini|Thumbs\.db)$/i.test(f)); } catch { return; } // made if missing
  if (files.length && !files.includes('demo-video.json')) throw new Error(`${ws} already has files and is not a demo workspace (no demo-video.json). Pick a new or empty folder`);
}

// demo-video.json, or a new one for the app. A file that will not parse stops setup: replacing it would lose the
// job's app folder and HyperFrames version.
export function readConfig(file, app) {
  if (!fs.existsSync(file)) return { app: app || null }; // a new workspace
  try { return readJson(file); } catch (e) {
    throw new Error(`${e.message}. Fix it or move it away, then run setup again`);
  }
}

// The workspace folder for parsed arguments.
export const resolveWorkspace = (o) => o.workspace || workspacePath(o.app, o.name);

function main() {
  let o;
  try { o = parseArgs(process.argv.slice(2)); } catch (e) { console.error(`${e.message}\n${USAGE}`); process.exitCode = 1; return; }
  if (o.help) { console.log(USAGE); return; }
  const ws = resolveWorkspace(o);
  if (o.printOnly) { console.log(ws); return; }
  if (o.app && !fs.existsSync(o.app)) { console.error(`no such folder: ${o.app}`); process.exitCode = 1; return; }
  if (o.app && !o.workspace && !isAppFolder(o.app)) console.error(`note: ${o.app} has no package.json, .git or .html; the workspace still goes next to it (${ws}). For an exact folder, use --workspace.`);
  const app = o.app;
  let cfgData;
  try { cfgData = readConfig(path.join(ws, 'demo-video.json'), app); } catch (e) { console.error(e.message); process.exitCode = 1; return; }
  // A workspace belongs to one app: never mix another app's takes and scenes into it.
  const other = otherApp(ws, app);
  if (other) { console.error(`${ws} is the workspace of another app (${other}). Ask the user, then use --name <name> for a new one next to the app, or --workspace <folder>.`); process.exitCode = 1; return; }
  // Windows backs Desktop, Documents and Pictures up to OneDrive by default: takes and frames there go to the cloud.
  const cloud = cloudFolder(ws);
  if (cloud) console.error(`warning: ${ws} is inside ${cloud}, so its recordings and frames sync to the cloud. Ask the user; a folder like ${path.join(os.homedir(), 'DemoVideos')} stays on this machine.`);
  const here = path.dirname(fileURLToPath(import.meta.url));
  const STAMP = path.join(ws, 'recorder', '.copied.json');
  const hash = (f) => crypto.createHash('sha256').update(fs.readFileSync(f)).digest('hex');
  let copied = {};
  copied = readJson(STAMP, {}); // {}: a first run, or a workspace from before stamps
  const kept = []; const refreshed = [];
  const copy = (from, to) => {
    const rel = path.relative(ws, to).split(path.sep).join('/');
    const src = hash(from);
    if (fs.existsSync(to)) {
      const now = hash(to);
      if (now === src) { copied[rel] = src; return; }
      // only a file we copied and nobody changed since is replaced; an edited (or unstamped) one stays
      if (copied[rel] !== now) { kept.push(rel); return; }
      refreshed.push(rel);
    }
    fs.mkdirSync(path.dirname(to), { recursive: true });
    fs.copyFileSync(from, to);
    copied[rel] = src;
  };
  for (const f of ['recorder.mjs', 'find-playwright.mjs', 'cut.mjs', 'sheet.mjs', 'sfx.mjs', 'sfx-packs.mjs', 'peaks.mjs', 'srctime.mjs', 'cleanup.mjs', 'final.mjs',
    'tool-path.mjs', 'cloud.mjs', 'read-json.mjs', 'scenes.example.mjs', 'voice.mjs', 'voice_mlx.py', 'edl.mjs', 'snap.mjs', 'phrases.mjs', 'cutplan.mjs', 'transcribe.mjs']) {
    copy(path.join(here, f), path.join(ws, 'recorder', f));
  }
  copy(path.join(here, 'demo-kit.js'), path.join(ws, 'assets', 'demo-kit.js'));
  copy(path.join(here, 'scene.css'), path.join(ws, 'assets', 'scene.css'));
  for (const d of ['raw', 'review', 'renders']) fs.mkdirSync(path.join(ws, d), { recursive: true });
  fs.writeFileSync(STAMP, JSON.stringify(copied, null, 1) + '\n');
  if (refreshed.length) console.error(`updated to this skill's version: ${refreshed.join(', ')}`);
  if (kept.length) console.error(`kept your edited copies (they may not match this skill's version; compare with ${here}): ${kept.join(', ')}`);
  // The app's folder, so find-playwright.mjs uses the app's own Playwright from the workspace too.
  // One HyperFrames version for the whole job: kept from an earlier run, else the newest now.
  const cfg = path.join(ws, 'demo-video.json');
  const hyperframes = pinHyperframes(cfgData.hyperframes);
  if (hyperframes && cfgData.hyperframes !== hyperframes) cfgData.hyperframes = hyperframes;
  fs.writeFileSync(cfg, JSON.stringify(cfgData, null, 1) + '\n');
  if (hyperframes) console.error(`hyperframes: ${hyperframes} for this whole job (demo-video.json); scripts/hf.mjs and the recorder scripts use it`);
  const plan = o.plan || path.join(process.cwd(), 'PLAN.md');
  if (o.plan && !fs.existsSync(o.plan)) console.error(`warning: no plan file at ${o.plan}, so none was copied`);
  else if (fs.existsSync(plan) && real(plan) !== real(path.join(ws, 'PLAN.md'))) fs.copyFileSync(plan, path.join(ws, 'PLAN.md'));
  const pkg = path.join(ws, 'package.json');
  if (!fs.existsSync(pkg)) fs.writeFileSync(pkg, JSON.stringify({ name: path.basename(ws), private: true, type: 'module' }, null, 2) + '\n');
  console.log(ws);
}

if (process.argv[1] && import.meta.url === pathToFileURL(fs.realpathSync(process.argv[1])).href) main();
