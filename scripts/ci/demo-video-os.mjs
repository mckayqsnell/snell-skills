// Unit test: check-setup.mjs's detectOs() picks the right os/<file>.md for each machine, and every file it names exists.
//   node scripts/ci/demo-video-os.mjs
//   node scripts/ci/demo-video-os.mjs --want linux|windows|macos   also run the real check here: it must name that OS and be ready
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const skill = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../skills/media/demo-video');
// check-setup.mjs loads find-playwright.mjs, which needs no Playwright until a check runs.
const { detectOs, checkSetup } = await import(pathToFileURL(path.join(skill, 'scripts/check-setup.mjs')).href);

const files = (map) => (f) => { if (f in map) return map[f]; throw new Error('ENOENT'); };
const ubuntu = 'ID=ubuntu\nID_LIKE=debian\nVERSION_ID="24.04"\nPRETTY_NAME="Ubuntu 24.04 LTS"\n';
const cases = [
  ['macOS', 'darwin', {}, {}, { os: 'macos', file: 'os/macos.md' }],
  ['Windows, Git Bash', 'win32', { MSYSTEM: 'MINGW64', PSModulePath: 'x' }, {}, { os: 'windows', file: 'os/windows.md', shell: 'git-bash' }],
  ['Windows, other shell', 'win32', { PSModulePath: 'x' }, {}, { os: 'windows', file: 'os/windows.md', shell: null }],
  ['Ubuntu', 'linux', {}, { '/etc/os-release': ubuntu, '/proc/version': 'Linux version 6.8.0 (gcc)' }, { os: 'linux', file: 'os/linux.md', pkg: 'apt', wsl: false, distro: 'ubuntu' }],
  ['WSL from /proc/version', 'linux', {}, { '/etc/os-release': ubuntu, '/proc/version': 'Linux version 5.15.167.4-microsoft-standard-WSL2' }, { os: 'linux', wsl: true }],
  ['WSL from WSL_DISTRO_NAME', 'linux', { WSL_DISTRO_NAME: 'Ubuntu' }, { '/etc/os-release': ubuntu }, { wsl: true }],
  ['Fedora', 'linux', {}, { '/etc/os-release': 'ID=fedora\nVERSION_ID=42\n' }, { pkg: 'dnf', distro: 'fedora' }],
  ['Arch', 'linux', {}, { '/etc/os-release': 'ID=arch\n' }, { pkg: 'pacman' }],
  ['Alpine', 'linux', {}, { '/etc/os-release': 'ID=alpine\n' }, { pkg: 'apk' }],
  ['no os-release', 'linux', {}, {}, { os: 'linux', pkg: null, distro: 'unknown' }],
];
let bad = 0;
for (const [name, platform, env, map, want] of cases) {
  const got = detectOs(env, platform, files(map));
  const wrong = Object.entries(want).filter(([k, v]) => got[k] !== v);
  if (!fs.existsSync(path.join(skill, got.file))) wrong.push(['file exists', got.file]);
  if (wrong.length) { bad++; console.error(`❌ ${name}: ${wrong.map(([k]) => `${k} = ${JSON.stringify(got[k])}, want ${JSON.stringify(want[k])}`).join('; ')}`); } else console.log(`✅ ${name} → ${got.file}`);
}
const want = process.argv[process.argv.indexOf('--want') + 1];
if (process.argv.includes('--want')) {
  const r = await checkSetup();
  const wrong = [];
  if (r.machine.os !== want) wrong.push(`os is ${r.machine.os}, want ${want}`);
  if (r.read !== `os/${want}.md`) wrong.push(`read is ${r.read}`);
  if (!r.ready) wrong.push(`not ready: ${r.checks.filter((c) => !c.ok && !c.fullOnly).map((c) => `${c.name} (${c.detail})`).join(', ')}`);
  if (wrong.length) { bad++; console.error(`❌ this machine: ${wrong.join('; ')}`); } else console.log(`✅ this machine: ${r.machine.label} → ${r.read}, ready`);
}
// tool-path.mjs: the folders winget, npm and a hand-unzipped ffmpeg use are added once, after what is already there.
const { extraDirs, withExtraDirs, registryPath } = await import(pathToFileURL(path.join(skill, 'scripts/tool-path.mjs')).href);
{
  const env = { LOCALAPPDATA: 'L', APPDATA: 'A', ProgramFiles: 'P' };
  const pkg = path.join('L', 'Microsoft', 'WinGet', 'Packages');
  const ffPkg = path.join(pkg, 'Gyan.FFmpeg_Microsoft.Winget.Source_8wekyb3d8bbwe', 'ffmpeg-8.0-full_build', 'bin');
  const real = new Set([path.join('L', 'Microsoft', 'WinGet', 'Links'), path.join('L', 'ffmpeg', 'ffmpeg-8.0-essentials_build', 'bin'), path.join('A', 'npm'), ffPkg]);
  const lists = { [path.join('L', 'ffmpeg')]: ['ffmpeg-8.0-essentials_build'], [pkg]: ['Gyan.FFmpeg_Microsoft.Winget.Source_8wekyb3d8bbwe', 'Other.Tool_x'], [path.join(pkg, 'Gyan.FFmpeg_Microsoft.Winget.Source_8wekyb3d8bbwe')]: ['ffmpeg-8.0-full_build'] };
  const got = extraDirs(env, (p) => real.has(p), (p) => { if (lists[p]) return lists[p]; throw new Error('ENOENT'); });
  const joined = withExtraDirs(`C:\\Windows;${path.join('A', 'npm').toUpperCase()}`, got);
  const ok = got.length === 4 && got.includes(ffPkg) && joined.startsWith('C:\\Windows;') && joined.split(';').length === 5;
  if (!ok) { bad++; console.error(`❌ tool-path: got ${JSON.stringify(got)} → ${joined}`); } else console.log('✅ tool-path adds winget (links and package), npm and unzipped-ffmpeg folders once');
  const reg = { 'HKCU\\Environment': '\r\nHKEY_CURRENT_USER\\Environment\r\n    Path    REG_EXPAND_SZ    %USERPROFILE%\\bin;C:\\Tools;\r\n' };
  const rp = registryPath({ USERPROFILE: 'C:\\Users\\Ann Lee' }, (k) => { if (reg[k]) return reg[k]; throw new Error('no value'); });
  if (rp.join('|') !== 'C:\\Users\\Ann Lee\\bin|C:\\Tools') { bad++; console.error(`❌ registryPath: ${JSON.stringify(rp)}`); } else console.log('✅ registryPath reads the user PATH and expands %VARS%');
}
// transcribe.mjs on Windows: npx-cli.js is found next to node, or next to the npx.cmd on PATH; never through a shell.
{
  const { winNpxCli } = await import(pathToFileURL(path.join(skill, 'scripts/transcribe.mjs')).href);
  const rel = path.join('node_modules', 'npm', 'bin', 'npx-cli.js');
  const volta = path.join('V', 'bin');
  const got = winNpxCli((p) => p === path.join(volta, rel), () => `${path.join(volta, 'npx.cmd')}\r\n`);
  const none = winNpxCli(() => false, () => { throw new Error('not found'); });
  if (got !== path.join(volta, rel) || none !== null) { bad++; console.error(`❌ winNpxCli: ${got} / ${none}`); } else console.log('✅ winNpxCli finds npx-cli.js beside npx.cmd, and gives up without a shell');
}
// --no-browser (and demo-video's --recorded) drives no app: the check must never ask for Playwright or a browser,
// only ffmpeg and the transcriber.
const footageChecks = ['ffmpeg', 'node', 'hyperframes', 'speech model'];
for (const opts of [{ noBrowser: true }, { recorded: true }]) {
  const rec = await checkSetup(opts);
  const extra = rec.checks.map((c) => c.name).filter((n) => !footageChecks.includes(n));
  const flag = Object.keys(opts)[0];
  if (rec.path !== 'no-browser' || extra.length) { bad++; console.error(`❌ ${flag} checks ${extra.join(', ') || rec.path}, want ffmpeg and the transcriber only`); } else console.log(`✅ ${flag} checks ffmpeg and the transcriber only`);
}
// a skill with no find-playwright.mjs (edit-video) gets the footage check even with no flag
const ev = path.resolve(skill, '../edit-video/scripts/check-setup.mjs');
if (fs.existsSync(ev)) {
  const r = await (await import(pathToFileURL(ev).href)).checkSetup();
  if (r.path !== 'no-browser') { bad++; console.error(`❌ edit-video's check-setup.mjs checks ${r.path}, want no-browser`); } else console.log('✅ edit-video\'s check-setup.mjs never looks for a browser');
}
if (bad) process.exit(1);
