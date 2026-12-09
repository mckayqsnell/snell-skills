// Synced from shared/media/scripts/install.mjs by pnpm run shared: edit it there.
// The one way the skills install a tool (tools/install.md). The facts and commands are in scripts/tools.mjs.
//   node "<skill>/scripts/install.mjs" <tool>            print the note for this OS: paste it in the chat as it is,
//                                                        then wait for a clear yes
//   node "<skill>/scripts/install.mjs" <tool> --agreed   only after that yes: run it, and log it in installs.json.
//                                                        It refuses (exit 5) until the note above was printed for
//                                                        this same command, so the note always comes first.
//   node "<skill>/scripts/install.mjs" <tool> --update   the same two steps for an update to a tool that is here
//                                                        (check-setup.mjs prints "update ..." lines)
//   node "<skill>/scripts/install.mjs" --list            the tools it knows
// A tool that changes the whole computer (an admin prompt, sudo) is never run here: it prints the line for the user
// to run (tools/install.md "Run a line yourself"). The log goes in the job's folder (next to demo-video.json or
// manifest.json), else in ~/.cache/snell-skills/installs.json.
// Exit codes: 0 done, or the note printed; 1 the install failed; 2 an unknown tool or bad arguments;
// 4 nothing run: the user runs the printed line, or it is a manual step; 5 nothing run: no note was given yet.
// This is a starting point: if a tool's install changes, fix scripts/tools.mjs or this copy (never the skill's own).
import './tool-path.mjs'; // Windows: find tools installed a moment ago
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import { detectOs } from './check-setup.mjs';
import { findRecord, jobVersion } from './hf.mjs';
import { readJson, writeJson } from './read-json.mjs';
import { hfCommand, NO_TELEMETRY, winNodeJs, npmView } from './transcribe.mjs';
import { loadTools, toolId, installFor, commandText, noteFor, runExe } from './tools.mjs';

export const PERSON_RUNS = 4;
export const NO_NOTE = 5;
// Only these programs are run, each with its arguments from tools.mjs as a list: never a shell line.
const RUNNERS = new Set(['npm', 'winget', 'brew', 'uv']);

// What install.mjs would do for a tool on this OS: { id, entry, command, note, kind } where kind is
// 'run' (it runs it after a yes), 'person' (the user runs the line) or 'manual' (nothing to run).
// An update runs the upgrade form of the same command: brew and winget "upgrade", npm and HyperFrames the newest.
export function updateEntry(entry) {
  if (!entry?.run || !['brew', 'winget'].includes(entry.run[0]) || entry.run[1] !== 'install') return entry;
  return { ...entry, run: [entry.run[0], 'upgrade', ...entry.run.slice(2)] };
}
export function plan(name, { m = detectOs(), version, update = false } = {}) {
  const id = toolId(name);
  if (!id) return null;
  const found = installFor(id, m.os);
  const entry = update ? updateEntry(found) : found;
  if (update && entry?.hf && !version) version = npmView() || undefined;
  const runs = Boolean(entry && (entry.hf || (entry.run && RUNNERS.has(entry.run[0]))));
  const v = entry?.hf ? version || jobVersion().version || 'latest' : undefined;
  const command = commandText(entry, { version: v });
  const kind = !entry || !command ? 'manual' : entry.machine || !runs ? 'person' : 'run';
  return { id, entry, command, version: v, kind, text: entry?.text || null, note: noteFor(id, command, { later: id === 'hyperframes', person: kind === 'person' }) };
}

// [program, arguments] for a tools.mjs entry. Windows: npm is a .cmd, so npm's own npm-cli.js runs under node.
export function argvFor(entry, { platform = process.platform, version, npmCli = () => winNodeJs('npm-cli.js', 'npm.cmd') } = {}) {
  if (entry.hf) return hfCommand(entry.hf, { download: true, version });
  const [prog, ...rest] = entry.run;
  if (prog === 'npm' && platform === 'win32') {
    const js = npmCli();
    if (!js) throw new Error('could not find npm\'s npm-cli.js next to node.exe: reinstall Node LTS');
    return [process.execPath, [js, ...rest]];
  }
  return [runExe(prog, { platform }), rest];
}

// Where the log goes: the job's folder, else ~/.cache/snell-skills.
export function logFile(dir = process.cwd(), home = os.homedir()) {
  const record = findRecord(dir);
  return record ? path.join(path.dirname(record), 'installs.json') : path.join(home, '.cache', 'snell-skills', 'installs.json');
}
export function logInstall(file, row) {
  const list = readJson(file, []);
  writeJson(file, [...(Array.isArray(list) ? list : []), row]);
}

// The notes printed, next to the log: --agreed runs only a command whose note was printed first.
export const notesFile = (log) => path.join(path.dirname(log), 'install-notes.json');
export function noteGiven(log, id, command) {
  const list = readJson(notesFile(log), []);
  return Array.isArray(list) && list.some((n) => n.tool === id && n.command === command);
}

function main() {
  const argv = process.argv.slice(2);
  const agreed = argv.includes('--agreed');
  const update = argv.includes('--update');
  const names = argv.filter((a) => !a.startsWith('--'));
  if (argv.includes('--list')) {
    for (const [id, t] of Object.entries(loadTools())) console.log(`${id.padEnd(13)} ${t.name}`);
    return;
  }
  if (names.length !== 1) { console.error('usage: node install.mjs <tool> [--agreed]   (node install.mjs --list names the tools)'); process.exit(2); }
  const m = detectOs();
  const p = plan(names[0], { m, update });
  if (p && update) p.note = p.note.replace(/^I need /, 'An update is out for ');
  if (!p) { console.error(`install: no tool named "${names[0]}" in scripts/tools.mjs (node install.mjs --list)`); process.exit(2); }
  if (p.kind === 'manual') {
    console.log(p.text ? `${p.id} on ${m.os}: ${p.text.replace(/`/g, '')}` : `${p.id}: nothing to install on ${m.os}`);
    process.exit(PERSON_RUNS);
  }
  const file = logFile();
  // Only the note step records the note. A refused --agreed shows it too, but a second --agreed still needs the note step.
  const printNote = (record = true) => {
    console.log(`note: ${p.note}`);
    if (record) try { logInstall(notesFile(file), { tool: p.id, command: p.command, at: new Date().toISOString() }); } catch { /* the note still shows */ }
  };
  if (!agreed) {
    printNote();
    console.log(p.kind === 'person'
      ? 'After a clear yes, the user runs this line themselves (it needs admin rights or sudo; tools/install.md "Run a line yourself").'
      : `Paste the note in the chat as it is and wait for a clear yes. Then run: node "${process.argv[1]}" ${p.id}${update ? ' --update' : ''} --agreed`);
    return;
  }
  if (p.kind === 'person') {
    console.log(`The user runs this line themselves (admin rights or sudo; tools/install.md "Run a line yourself"):\n  ${p.command}`);
    process.exit(PERSON_RUNS);
  }
  if (!noteGiven(file, p.id, p.command)) {
    printNote(false);
    console.log(`Nothing installed: the note comes first. Paste it in the chat as it is, end your turn, and wait for the user's yes. An earlier "install what you need" is not that yes. Then run: node "${process.argv[1]}" ${p.id}${update ? ' --update' : ''}, then the same with --agreed`);
    process.exit(NO_NOTE);
  }
  const [cmd, list] = argvFor(p.entry, { version: p.version });
  console.error(`install: ${p.command}`);
  const r = spawnSync(cmd, list, { stdio: 'inherit', env: { ...process.env, ...NO_TELEMETRY }, windowsHide: true });
  const ok = r.status === 0;
  try { logInstall(file, { tool: p.id, command: p.command, os: m.os, at: new Date().toISOString(), ok, exit: r.status ?? null }); } catch (e) { console.error(`install: could not write the log ${file} (${e.message})`); }
  if (!ok) { console.error(`install: ${p.id} failed (${r.error?.message || `exit ${r.status}`}). tools/install.md "When an install gets stuck".`); process.exit(1); }
  console.log(`installed: ${p.id} (logged in ${file})`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(fs.realpathSync(process.argv[1])).href) main();
