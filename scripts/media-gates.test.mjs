// Unit tests for the media skills' gates and helpers: the plan gate, install notes and install.mjs, one HyperFrames
// version per job (hf.mjs, hf-init.mjs), JSON that Windows PowerShell 5.1 wrote, the Windows tool paths, the
// work-folder lock, the edit approval and copy mode, captions, demo-video's setup.mjs workspace rules and final.mjs's
// review gate, and machine.mjs's frame rate. The ffmpeg parts run end to end in scripts/ci/.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawn, spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { cues, fits, parseSrt, fitCues, toSrt } from "../skills/media/edit-video/scripts/timeline.mjs";
import { uncut, outputShape } from "../skills/media/edit-video/scripts/plan.mjs";
import { readJson, parseJson, writeJson, lockWork, lockHolder, mbpsFor, encoderArgs } from "../skills/media/edit-video/scripts/media.mjs";
import { checkWorkFolder, jobName, freeWorkFolder, copyPlan, sameJob } from "../skills/media/edit-video/scripts/preflight.mjs";
import { installNote, planGate, NO_PLAN, updateChecks, transcriberChecks } from "../skills/media/edit-video/scripts/check-setup.mjs";
import { captionHtml } from "../skills/media/edit-video/scripts/captions.mjs";
import { copyProject, savedVersion, localGsap, vendoredGsap } from "../skills/media/edit-video/scripts/hf-init.mjs";
import {
  hf,
  hfCommand,
  hfVersion,
  pinHyperframes,
  transcribeDownloads,
  NEEDS_DOWNLOAD,
  DownloadNeeded,
  hyperframesFix,
  parakeetFix,
  hfCached,
  hfUpdate,
  newerFirst,
} from "../skills/media/edit-video/scripts/transcribe.mjs";
import { extraDirs, findTool, shellExe } from "../skills/media/edit-video/scripts/tool-path.mjs";
import { loadTools, toolId, installFor, commandText, runExe } from "../skills/media/edit-video/scripts/tools.mjs";
import { plan as installPlan, argvFor as installArgv, logFile as installLog, updateEntry } from "../skills/media/edit-video/scripts/install.mjs";
import { coarseWarning } from "../skills/media/edit-video/scripts/phrases.mjs";
import { copyOnly, tooBig } from "../skills/media/edit-video/scripts/render.mjs";
import { recommendFps } from "../skills/media/edit-video/scripts/machine.mjs";
import { isAppFolder, workspacePath, parseArgs, resolveWorkspace, otherApp, readConfig } from "../skills/media/demo-video/scripts/setup.mjs";
import { reviewStatus, gate, parseArgs as finalArgs } from "../skills/media/demo-video/scripts/final.mjs";

const DV = path.resolve(import.meta.dirname, "../skills/media/demo-video/scripts");

// No npm lookups in the tests: every call uses this version unless a test passes its own.
process.env.HYPERFRAMES_VERSION = "0.10.11";

test("uncut: a chapters-only job (one file split end to end) has no edge to move", () => {
  const whole = [
    { src: "s1", from: 0, to: 61.2, duration: 180 },
    { src: "s1", from: 61.2, to: 120, duration: 180 },
    { src: "s1", from: 120, to: 180, duration: 180 },
  ];
  assert.deepEqual(uncut(whole), [
    { from: true, to: true },
    { from: true, to: true },
    { from: true, to: true },
  ]);
  // a real cut between pieces, and a piece of another file: those edges may move
  const cut = [
    { src: "s1", from: 5, to: 60, duration: 180 },
    { src: "s1", from: 75, to: 180, duration: 180 },
    { src: "s2", from: 0, to: 30, duration: 90 },
  ];
  assert.deepEqual(uncut(cut), [
    { from: false, to: false },
    { from: false, to: true },
    { from: true, to: false },
  ]);
});

test("transcribe downloads nothing without a yes: a missing CLI or model is a DownloadNeeded with its size", () => {
  const cli = transcribeDownloads({ cli: null }, "darwin");
  assert.equal(cli.code, "NEEDS_DOWNLOAD");
  assert.equal(cli.exitCode, NEEDS_DOWNLOAD);
  assert.match(cli.message, /30 MB[\s\S]*--yes-download/);
  assert.match(transcribeDownloads({ cli: "1", parakeet: false, whisper: false }, "linux").message, /470 MB/);
  assert.equal(transcribeDownloads({ cli: "1", parakeet: false, whisper: true }, "linux"), null);
  assert.equal(transcribeDownloads({ cli: "1", parakeet: false, whisper: false }, "win32"), null); // Windows: Parakeet's own check
});

test("hf: the job's exact HyperFrames version, --no unless a download was allowed, and telemetry always off", () => {
  const [, args] = hfCommand(["--version"], { download: false, platform: "linux", cli: "" });
  assert.deepEqual(args, ["--no", "--", "hyperframes@0.10.11", "--version"]);
  assert.equal(hfCommand(["x"], { platform: "linux", cli: "", version: "1.2.3" })[1][2], "hyperframes@1.2.3");
  assert.equal(hfCommand(["x"], { platform: "linux", cli: "" })[1][0], "--yes");
  const [winCmd, winArgs] = hfCommand(["x"], { platform: "win32", cli: "", npxCli: () => "C:/npm/npx-cli.js" });
  assert.equal(winCmd, process.execPath);
  assert.deepEqual(winArgs.slice(0, 3), ["C:/npm/npx-cli.js", "--yes", "--"]);
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "hf-env-"));
  const fake = path.join(tmp, "cli.mjs");
  fs.writeFileSync(fake, "console.log(JSON.stringify({ a: process.env.HYPERFRAMES_NO_TELEMETRY, b: process.env.DO_NOT_TRACK }));\n");
  const saved = process.env.HYPERFRAMES_CLI;
  try {
    process.env.HYPERFRAMES_CLI = fake;
    assert.deepEqual(JSON.parse(hf(["--version"], { env: { ...process.env, DO_NOT_TRACK: "0" } })), { a: "1", b: "1" });
  } finally {
    if (saved === undefined) delete process.env.HYPERFRAMES_CLI;
    else process.env.HYPERFRAMES_CLI = saved;
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test("HyperFrames version: looked up once, saved for the job, and never @latest while a version is known", () => {
  let looks = 0;
  const view = () => {
    looks++;
    return "0.10.22";
  };
  assert.equal(hfVersion({ env: { HYPERFRAMES_VERSION: "0.9.1" }, view }), "0.9.1");
  const none = () => []; // nothing downloaded on this machine
  assert.equal(hfVersion({ env: { HYPERFRAMES_VERSION: "nope; rm -rf" }, view: () => null, cached: none }), "latest"); // offline, junk ignored
  // a saved version wins over the newest, and is set for every later call in the run
  const env = {};
  assert.equal(pinHyperframes("0.10.21", { env, view }), "0.10.21");
  assert.equal(env.HYPERFRAMES_VERSION, "0.10.21");
  assert.equal(looks, 0);
  // offline with nothing saved: nothing to save
  assert.equal(pinHyperframes(undefined, { env: {}, view: () => null, cached: none }), null);
});

test("hf: npm's 'npx canceled' (a version not downloaded yet) becomes a plain DownloadNeeded", () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "hf-canceled-"));
  const fake = path.join(tmp, "cli.mjs");
  fs.writeFileSync(fake, 'console.error("npm error npx canceled due to missing packages and no YES option: [hyperframes@0.10.22]"); process.exit(1);\n');
  const saved = process.env.HYPERFRAMES_CLI;
  try {
    process.env.HYPERFRAMES_CLI = fake;
    assert.throws(
      () => hf(["transcribe", "a.wav"]),
      (e) => e instanceof DownloadNeeded && /HyperFrames 0\.10\.11[\s\S]*30 MB/.test(e.message),
    );
  } finally {
    if (saved === undefined) delete process.env.HYPERFRAMES_CLI;
    else process.env.HYPERFRAMES_CLI = saved;
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test("install notes: what, who, license, size and the exact command, ready to paste", () => {
  const fix = "winget install -e --id Gyan.FFmpeg --scope user --accept-package-agreements   (no admin needed)";
  const n = installNote("ffmpeg", fix);
  for (const part of [/ffmpeg/, /FFmpeg project/, /LGPL/, /business use/, /MB/, /--accept/, /OK to go ahead\?$/]) assert.match(n, part);
  assert.ok(!n.includes("no admin needed"), "the hint after the command is not part of the command");
  assert.match(installNote("hyperframes", "npx --yes -- hyperframes@0.10.11 --version", { later: true }), /opencv\.js[\s\S]*GSAP/);
  assert.equal(installNote("node", "install the current Node LTS (tools/tools.md)"), null); // not a command
  const checks = transcriberChecks({ os: "windows" }, { cli: null }, "24.1.0");
  assert.match(checks[1].fix, /install\.mjs" hyperframes --agreed/);
  assert.match(checks[2].fix, /install\.mjs" parakeet --agreed/);
  // the note names what install.mjs really runs: the job's exact version
  assert.match(
    installNote("hyperframes", checks[1].fix, { m: { os: "windows" } }),
    /I will run: \S*HYPERFRAMES_NO_TELEMETRY\S* \S*DO_NOT_TRACK\S* npx(\.cmd)? --yes -- hyperframes@0\.10\.11 --version\./,
  );
  assert.match(
    installNote("speech model", checks[2].fix, { m: { os: "windows" } }),
    /Parakeet[\s\S]*NVIDIA[\s\S]*640 MB[\s\S]*hyperframes@0\.10\.11 models install parakeet/,
  );
  // a machine-wide install (the Windows Node line needs admin) is the user's to run, not "I will run"
  const node = installNote("node", 'node "x/scripts/install.mjs" node --agreed', { m: { os: "windows" } });
  assert.match(node, /Please run this yourself[\s\S]*admin rights[\s\S]*Tell me when it is done\.$/);
  assert.ok(!node.includes("I will run"));
  assert.match(installPlan("git", { m: { os: "windows" } }).note, /Please run this yourself/);
});

test("install.mjs: the note first, a run only for user installs, machine-wide lines go to the user", () => {
  const win = { os: "windows" };
  assert.equal(installPlan("node", { m: win }).kind, "person");
  assert.equal(installPlan("git", { m: win }).kind, "person");
  const ff = installPlan("ffmpeg", { m: win });
  assert.equal(ff.kind, "run");
  assert.match(ff.note, /I will run: (winget|& "[^"]+winget\.exe") install -e --id Gyan\.FFmpeg --scope user/);
  assert.equal(installPlan("ffmpeg", { m: { os: "linux" } }).kind, "manual");
  assert.equal(installPlan("uisfx", { m: win }).kind, "manual");
  assert.equal(installPlan("nope", { m: win }), null);
  const hfp = installPlan("hyperframes", { m: { os: "macos" }, version: "1.2.3" });
  assert.equal(hfp.command, commandText({ hf: ["--version"] }, { version: "1.2.3" }));
  // every HyperFrames line handed out turns telemetry off, or goes through install.mjs (which sets it)
  assert.equal(
    commandText({ hf: ["--version"] }, { version: "1.2.3", platform: "linux" }),
    "HYPERFRAMES_NO_TELEMETRY=1 DO_NOT_TRACK=1 npx --yes -- hyperframes@1.2.3 --version",
  );
  assert.equal(
    commandText({ hf: ["--version"] }, { version: "1.2.3", platform: "win32" }),
    "$env:HYPERFRAMES_NO_TELEMETRY='1'; $env:DO_NOT_TRACK='1'; npx.cmd --yes -- hyperframes@1.2.3 --version",
  );
  for (const fix of [hyperframesFix("1.2.3"), parakeetFix("1.2.3")]) assert.match(fix, /install\.mjs" \w+ --agreed/);
  for (const platform of ["win32", "linux"])
    for (const fix of [hyperframesFix("1.2.3", { install: false, platform }), parakeetFix("1.2.3", { install: false, platform })])
      assert.match(fix, /HYPERFRAMES_NO_TELEMETRY\S* \S*DO_NOT_TRACK/);
  // winget off the shell's PATH: the line names it by its full path, and install.mjs starts that file
  const winget = { run: ["winget", "install", "-e", "--id", "Gyan.FFmpeg"] };
  const full = "C:\\L\\Microsoft\\WindowsApps\\winget.exe";
  assert.equal(commandText(winget, { platform: "win32", exe: () => `& "${full}"` }), `& "${full}" install -e --id Gyan.FFmpeg`);
  assert.deepEqual(installArgv(winget, { platform: "win32" })[1], ["install", "-e", "--id", "Gyan.FFmpeg"]);
  assert.equal(runExe("winget", { platform: "win32", find: () => full }), full);
  assert.equal(runExe("brew", { platform: "darwin" }), "brew");
  // after a winget install, ffmpeg is in WinGet\Links: the scripts add it to their PATH
  assert.ok(
    extraDirs(
      { LOCALAPPDATA: path.join(path.sep, "L") },
      () => true,
      () => [],
    ).includes(path.join(path.sep, "L", "Microsoft", "WinGet", "Links")),
  );
  const L = path.join(path.sep, "L");
  const have = (p) => p === path.join(L, "Microsoft", "WindowsApps", "winget.exe") || p === path.join(L, "Microsoft", "WindowsApps");
  assert.equal(
    shellExe("winget", { env: { LOCALAPPDATA: L }, shellPath: "", exists: have, list: () => [] }),
    `& "${path.join(L, "Microsoft", "WindowsApps", "winget.exe")}"`,
  );
  assert.equal(shellExe("winget", { env: { LOCALAPPDATA: L }, shellPath: path.join(L, "Microsoft", "WindowsApps"), exists: have, list: () => [] }), "winget");
  // Windows: npm runs as node npm-cli.js, never through a shell
  const [cmd, list] = installArgv({ run: ["npm", "install", "-g", "@playwright/cli@latest"] }, { platform: "win32", npmCli: () => "C:/n/npm-cli.js" });
  assert.equal(cmd, process.execPath);
  assert.deepEqual(list, ["C:/n/npm-cli.js", "install", "-g", "@playwright/cli@latest"]);
  assert.deepEqual(installArgv({ run: ["brew", "install", "ffmpeg"] }, { platform: "darwin" }), ["brew", ["install", "ffmpeg"]]);
});

test("install notes: the whisper fix reads as one command, and a sudo line is for the user to run", () => {
  const mac = transcriberChecks({ os: "macos" }, { cli: "0.10.11", version: "0.10.11", parakeet: false, whisper: false }, "24.1.0");
  const note = installNote("speech model", mac[2].fix);
  assert.match(
    note,
    /I will run: (?:HYPERFRAMES_NO_TELEMETRY=1 DO_NOT_TRACK=1 )?npx --yes -- hyperframes@0\.10\.11 models install parakeet\. OK to go ahead\?$/,
  );
  assert.ok(!/\(one time|; or,|--yes-download/.test(note), note);
  const sudo = installNote("ffmpeg", "sudo apt-get install -y ffmpeg");
  assert.match(sudo, /Please run this yourself[^:]*: sudo apt-get install -y ffmpeg\./);
  assert.ok(!/I will run|OK to go ahead/.test(sudo), sudo);
  assert.match(installNote("browser-deps", 'sudo "/usr/bin/node" "/x/cli.js" install-deps chromium'), /Please run this yourself/);
});

test("work folder name: the video's own name; another job's folder is never reused", () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "ev-name-"));
  try {
    const a = path.join(tmp, "in", "Product walkthrough.mp4");
    const b = path.join(tmp, "in", "support clip.mp4");
    assert.equal(
      jobName([a], [a], () => false),
      "Product walkthrough",
    );
    assert.equal(
      jobName([path.join(tmp, "in")], [a, b], () => true),
      "in",
    );
    assert.equal(
      jobName([a, b], [a, b], () => false),
      "in",
    );
    const root = path.join(tmp, "VideoWork");
    assert.equal(freeWorkFolder(root, "clip", [a]), path.join(root, "clip"));
    fs.mkdirSync(path.join(root, "clip"), { recursive: true });
    fs.writeFileSync(path.join(root, "clip", "manifest.json"), "\uFEFF" + JSON.stringify({ sources: [{ id: "s1", original: a }] }));
    assert.equal(freeWorkFolder(root, "clip", [a]), path.join(root, "clip")); // the same job: reused
    // another job: refused, never a quiet -2; the error names a free name to pass
    assert.throws(() => freeWorkFolder(root, "clip", [b]), /another job[\s\S]*--name clip-2/);
    fs.mkdirSync(path.join(root, "clip-2"));
    fs.writeFileSync(path.join(root, "clip-2", "x.txt"), "someone's file");
    assert.throws(() => freeWorkFolder(root, "clip", [b]), /--name clip-3/);
    assert.ok(sameJob([{ original: a }], [a, b]));
    assert.ok(!sameJob([{ original: a }], [b]));
    assert.throws(() => checkWorkFolder(path.join(root, "clip"), true, [b]), /another job/);
    assert.doesNotThrow(() => checkWorkFolder(path.join(root, "clip"), true, [a]));
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test("work folder: two files in one folder get their own work folders; neither job's manifest is rewritten", () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "ev-two-files-"));
  try {
    const a = path.join(tmp, "in", "lesson-one.mp4");
    const b = path.join(tmp, "in", "lesson-two.mp4");
    const root = path.join(tmp, "VideoWork");
    const wa = freeWorkFolder(
      root,
      jobName([a], [a], () => false),
      [a],
    );
    const wb = freeWorkFolder(
      root,
      jobName([b], [b], () => false),
      [b],
    );
    assert.notEqual(wa, wb);
    fs.mkdirSync(wa, { recursive: true });
    fs.writeFileSync(path.join(wa, "manifest.json"), JSON.stringify({ sources: [{ id: "s1", original: a }] }));
    // the same name picked by hand for the second file is refused
    assert.throws(() => checkWorkFolder(wa, false, [b]), /another job/);
    assert.equal(readJson(path.join(wa, "manifest.json")).sources[0].original, a);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test("work folder lock: a live run holds it; a lock left by a run that ended is cleared", () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "ev-lock-"));
  try {
    const release = lockWork(tmp, "words");
    assert.equal(lockHolder(tmp).step, "words");
    assert.equal(lockWork(tmp, "words")(), undefined, "the same process may take it again");
    assert.equal(lockHolder(tmp), null, "released");
    release();
    fs.writeFileSync(path.join(tmp, ".lock"), JSON.stringify({ pid: 999999, step: "render", at: "then" }));
    assert.throws(() => lockWork(tmp, "words", { alive: () => true }), /in use by another run \(render, process 999999/);
    assert.throws(() => checkWorkFolder(tmp, true, [], { holder: (w) => lockHolder(w, { alive: () => true }) }), /in use/);
    const r = lockWork(tmp, "words", { alive: () => false }); // that run ended
    assert.equal(lockHolder(tmp).pid, process.pid);
    r();
    assert.ok(!fs.existsSync(path.join(tmp, ".lock")));
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test("work folder lock: a second preflight on the same folder is refused while the first runs, and works after it ends", async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "ev-lock2-"));
  const first = spawn(process.execPath, ["-e", "setTimeout(() => {}, 60000)"], { stdio: "ignore" });
  try {
    const clip = path.join(tmp, "clip.mp4");
    fs.writeFileSync(clip, "not really a video");
    const work = path.join(tmp, "work");
    fs.mkdirSync(work);
    // the first preflight is still running: it holds the lock
    fs.writeFileSync(path.join(work, ".lock"), JSON.stringify({ pid: first.pid, step: "preflight", at: new Date().toISOString() }));
    const pre = fileURLToPath(new URL("../skills/media/edit-video/scripts/preflight.mjs", import.meta.url));
    const env = { ...process.env, HYPERFRAMES_VERSION: "0.10.11" };
    const busy = spawnSync(process.execPath, [pre, clip, "--work", work], { encoding: "utf8", env });
    assert.equal(busy.status, 1);
    assert.match(busy.stderr, /in use by another run \(preflight, process \d+/);
    assert.ok(!fs.existsSync(path.join(work, "manifest.json")));
    first.kill();
    await new Promise((r) => first.once("exit", r));
    const again = spawnSync(process.execPath, [pre, clip, "--work", work], { encoding: "utf8", env });
    assert.equal(again.status, 0, again.stderr);
    assert.equal(readJson(path.join(work, "manifest.json")).sources[0].name, "clip.mp4");
    assert.ok(!fs.existsSync(path.join(work, ".lock")), "released at the end");
  } finally {
    first.kill();
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test("readJson: plain UTF-8, a BOM, UTF-16 LE and BE all read; a bad file is named; writeJson writes no BOM", () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "ev-json-"));
  try {
    const f = (name, bytes) => {
      const p = path.join(tmp, name);
      fs.writeFileSync(p, bytes);
      return p;
    };
    const text = '{"say":"café ’s"}';
    const be = Buffer.from(text, "utf16le").swap16();
    assert.equal(readJson(f("plain.json", text)).say, "café ’s");
    assert.equal(readJson(f("bom.json", Buffer.concat([Buffer.from([0xef, 0xbb, 0xbf]), Buffer.from(text)]))).say, "café ’s");
    assert.equal(readJson(f("le.json", Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from(text, "utf16le")]))).say, "café ’s");
    assert.equal(readJson(f("be.json", Buffer.concat([Buffer.from([0xfe, 0xff]), be]))).say, "café ’s");
    const bad = f("bad.json", "{ nope");
    assert.throws(
      () => readJson(bad),
      (e) => e.message.includes(bad),
    );
    assert.throws(() => readJson(path.join(tmp, "gone.json")), /gone\.json: no such file/);
    assert.deepEqual(readJson(bad, {}), {});
    // only a missing file gets the fallback: one that cannot be read (here a folder) must not look free
    assert.deepEqual(readJson(path.join(tmp, "gone.json"), { free: true }), { free: true });
    assert.deepEqual(readJson(path.join(bad, "below.json"), { free: true }), { free: true }, "ENOTDIR");
    assert.throws(() => readJson(tmp, { free: true }), /cannot read/);
    const out = path.join(tmp, "out", "w.json");
    writeJson(out, { a: 1 });
    const bytes = fs.readFileSync(out);
    assert.notEqual(bytes[0], 0xef);
    assert.deepEqual(JSON.parse(bytes.toString("utf8")), { a: 1 });
    assert.deepEqual(fs.readdirSync(path.dirname(out)), ["w.json"]);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test("tool-path: Node unzipped into LOCALAPPDATA and winget off PATH are found", () => {
  const L = path.join(path.sep, "L");
  const have = new Set([
    path.join(L, "nodejs"),
    path.join(L, "nodejs", "node.exe"),
    path.join(L, "Programs", "nodejs"),
    path.join(L, "Programs", "nodejs", "node-v24.11.0-win-x64"),
    path.join(L, "Programs", "nodejs", "node-v24.11.0-win-x64", "node.exe"),
    path.join(L, "Microsoft", "WindowsApps"),
    path.join(L, "Microsoft", "WindowsApps", "winget.exe"),
  ]);
  const exists = (p) => have.has(p);
  const list = (d) => {
    if (d === path.join(L, "Programs", "nodejs")) return ["node-v24.11.0-win-x64"];
    throw new Error("ENOENT");
  };
  const env = { LOCALAPPDATA: L, PATH: "" };
  const dirs = extraDirs(env, exists, list);
  for (const d of [path.join(L, "nodejs"), path.join(L, "Programs", "nodejs", "node-v24.11.0-win-x64"), path.join(L, "Microsoft", "WindowsApps")])
    assert.ok(dirs.includes(d), d);
  assert.equal(findTool("winget.exe", env, exists, list), path.join(L, "Microsoft", "WindowsApps", "winget.exe"));
  assert.equal(findTool("node.exe", env, exists, list), path.join(L, "nodejs", "node.exe"));
  assert.equal(findTool("ffmpeg.exe", env, exists, list), null);
});

test("words: the coarse-times warning only suggests Parakeet when Parakeet was not the engine", () => {
  assert.match(coarseWarning("whisper"), /Parakeet gives better times/);
  assert.match(coarseWarning(undefined), /Parakeet gives better times/);
  assert.match(coarseWarning("parakeet"), /coarse/);
  assert.ok(!/install/i.test(coarseWarning("parakeet")));
});

test("render: a chapters-only job (every frame of one file) is copied; any cut, card or burn-in encodes", () => {
  const src = { id: "s1", path: "/f/a.mp4", duration: 150, video: { codec: "h264", width: 1920, height: 1080, fps: 29.97 }, audio: { codec: "aac" } };
  const seg = (from, to, chapter) => ({ src: "s1", from, to, chapter, len: to - from });
  const r = (o = {}) => ({
    cards: {},
    plan: {},
    shape: { width: 1920, height: 1080, fps: 30 },
    manifest: { sources: [src] },
    segments: [seg(0, 50, "One"), seg(50, 100, "Two"), seg(100, 150, "Three")],
    ...o,
  });
  const c = copyOnly(r());
  assert.ok(c);
  assert.deepEqual(
    c.segments.map((s) => s.at),
    [0, 50, 100],
  );
  assert.equal(copyOnly(r({ segments: [seg(0, 50), seg(60, 150)] })), null); // a cut
  assert.equal(copyOnly(r({ segments: [seg(3, 150)] })), null); // the start trimmed
  assert.equal(copyOnly(r({ cards: { title: { kind: "brand" } } })), null);
  assert.equal(copyOnly(r(), { burn: true }), null);
  assert.equal(copyOnly(r(), { clips: [{ title: "x", pieces: [1] }] }), null);
  assert.equal(copyOnly(r({ shape: { width: 1280, height: 720, fps: 30 } })), null); // a new size
  assert.equal(copyOnly(r({ shape: { width: 1920, height: 1080, fps: 60 } })), null); // a new frame rate
  // a 4K or 60 fps source the plan fits to 1080p or 30 fps: encoded, not copied as is
  assert.equal(copyOnly(r({ manifest: { sources: [{ ...src, video: { ...src.video, width: 3840, height: 2160 } }] } })), null);
  assert.equal(copyOnly(r({ manifest: { sources: [{ ...src, video: { ...src.video, fps: 60 } }] } })), null);
  // output set to the footage's own shape still copies
  assert.ok(copyOnly(r({ plan: { output: { fps: 30 } } })));
  assert.equal(copyOnly(r({ manifest: { sources: [{ ...src, video: { codec: "vp9" } }] } })), null); // MP4 can't take it as is
});

test("output shape: the footage's frame rate up to 60, or the one the user picked", () => {
  const src = (fps, width = 1920, height = 1080) => [{ video: { width, height, fps } }];
  assert.deepEqual(outputShape({}, src(29.97)), { width: 1920, height: 1080, fps: 30 });
  assert.equal(outputShape({}, src(60)).fps, 60);
  assert.equal(outputShape({}, src(120)).fps, 60);
  assert.equal(outputShape({}, src(24)).fps, 24);
  assert.equal(outputShape({ output: { fps: 30 } }, src(60)).fps, 30);
  assert.equal(outputShape({}, []).fps, 30);
  assert.deepEqual(outputShape({}, src(30, 3840, 2160)), { width: 1920, height: 1080, fps: 30 });
});

test("tooBig: a captioned render is held to 1.5 times the lower of the footage's and the plain cut's rate", () => {
  // 260 MB for 4 min against 74 MB: about 8.3 Mb/s against 2.4
  const fat = tooBig({ bytes: 260e6, seconds: 250, refBytes: 74e6, refSeconds: 250, height: 1080 });
  assert.equal(fat.shrink, true);
  assert.equal(fat.mbps, 8.32);
  assert.equal(tooBig({ bytes: 90e6, seconds: 250, refBytes: 74e6, refSeconds: 250 }).shrink, false);
  // a real case: 2.25 Mb/s captioned, 2.38 Mb/s plain cut (VideoToolbox), 1.15 Mb/s footage: too big, and the
  // limit it shrinks to puts 4 minutes near 50 MB
  const r2 = tooBig({ bytes: (2.25e6 * 269) / 8, seconds: 269, refBytes: (2.38e6 * 269) / 8, refSeconds: 269, srcBytes: (1.15e6 * 360) / 8, srcSeconds: 360 });
  assert.equal(r2.shrink, true);
  assert.equal(r2.src, 1.15);
  assert.ok(Math.abs(r2.limit - 1.725) < 0.01, String(r2.limit));
  const mb4 = (r2.limit * 1e6 * 240) / 8 / 1e6;
  assert.ok(mb4 > 45 && mb4 < 56, `${mb4} MB`);
  // a small footage rate never sets the bar under 1 Mb/s
  assert.equal(tooBig({ bytes: 25e6, seconds: 250, refBytes: 5e6, refSeconds: 250 }).shrink, false);
  assert.equal(tooBig({ bytes: 25e6, seconds: 250, refBytes: 74e6, refSeconds: 250, srcBytes: 1e6, srcSeconds: 250 }).limit, 1);
  // no ref and no footage: the rate render.mjs aims at for that height
  assert.equal(tooBig({ bytes: 260e6, seconds: 250, height: 1080 }).shrink, true);
  assert.equal(tooBig({ bytes: 100e6, seconds: 250, height: 1080 }).limit, mbpsFor(1080));
  // a hardware encoder can aim lower than the height's default
  assert.deepEqual(encoderArgs("h264_videotoolbox", 1080, 30, 3).slice(2, 4), ["-b:v", "3M"]);
});

const HF = fileURLToPath(new URL("../skills/media/edit-video/scripts/hf.mjs", import.meta.url));
const runHf = (cwd, args, env) => spawnSync(process.execPath, [HF, ...args], { cwd, encoding: "utf8", env: { ...process.env, ...env } });

test("hf.mjs: the job keeps its version when 'latest' moves between two calls", () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "hf-pin-"));
  try {
    const job = path.join(tmp, "job");
    fs.mkdirSync(path.join(job, "cards"), { recursive: true });
    fs.writeFileSync(path.join(job, "manifest.json"), '﻿{"version":1,"sources":[]}');
    const cli = path.join(tmp, "cli.mjs");
    fs.writeFileSync(
      cli,
      "console.log(process.env.HYPERFRAMES_VERSION + ' ' + process.argv.slice(2).join(' ')); process.exit(Number(process.env.FAKE_EXIT || 0));\n",
    );
    // HYPERFRAMES_VERSION stands in for "the newest on npm" when the record has none
    const one = runHf(path.join(job, "cards"), ["render", "-o", "a b.mp4"], { HYPERFRAMES_CLI: cli, HYPERFRAMES_VERSION: "1.0.0" });
    assert.equal(one.status, 0, one.stderr);
    assert.equal(one.stdout.trim(), "1.0.0 render -o a b.mp4");
    assert.equal(readJson(path.join(job, "manifest.json")).hyperframes, "1.0.0");
    const two = runHf(path.join(job, "cards"), ["check", "--json", "--save-output", "check.json"], {
      HYPERFRAMES_CLI: cli,
      HYPERFRAMES_VERSION: "1.1.0",
      FAKE_EXIT: "4",
    });
    assert.equal(two.status, 4, "the exit code is passed through");
    const saved = fs.readFileSync(path.join(job, "cards", "check.json"));
    assert.notEqual(saved[0], 0xef, "no BOM");
    assert.equal(saved.toString("utf8").trim(), "1.0.0 check --json");
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test("captions: at most 2 lines of 42 characters, in the .srt cues and in the HyperFrames clips", () => {
  // uneven words: 84 characters or less in all, but no balanced split keeps both lines within 42
  const long = "a".repeat(30);
  const words = [long, "bb", long, "cc", "dd"].map((text, i) => ({ text, start: i * 0.5, end: i * 0.5 + 0.4, piece: 1 }));
  for (const q of cues(words)) for (const line of q.text.split("\n")) assert.ok(line.length <= 42, line);
  assert.equal(fits("one two three", 42, 2), true);
  assert.equal(fits(`${long} ${long} ${long}`, 42, 2), false);
  // a real case: a cue of about 70 characters shown as one line, and a cue too long for 2 lines
  const srt =
    "1\n00:01:38,178 --> 00:01:43,197\nit. Sorry, I lost my place for a second, right, let's open the article on material\n\n" +
    "2\r\n00:01:44,000 --> 00:01:50,000\r\nthis cue is far too long for two lines of forty two characters so it is split into two cues in turn\r\n";
  const list = parseSrt(srt);
  assert.equal(list.length, 2);
  assert.equal(list[0].start, 98.178);
  const re = fitCues(list);
  assert.equal(re.length, 3);
  for (const c of re) {
    assert.ok(c.text.split("\n").length <= 2, c.text);
    for (const line of c.text.split("\n")) assert.ok(line.length <= 42, line);
  }
  assert.equal(re[1].start, 104);
  assert.equal(re[2].end, 110);
  assert.ok(re[1].end > re[1].start && re[1].end === re[2].start);
  const html = captionHtml([{ start: 1, end: 3, text: "it. Sorry, I lost my place for a second, right, let's open the article on material" }]);
  assert.match(html, /^<div id="cap-1" class="clip caption" style="white-space: nowrap" data-start="1\.000" data-duration="2\.000" data-track-index="1">/);
  const inner = html.replace(/^<div[^>]*>|<\/div>$/g, "").split("<br>");
  assert.equal(inner.length, 2);
  for (const line of inner) assert.ok(line.replace(/&#?\w+;/g, "x").length <= 42, line);
  assert.match(captionHtml([{ start: 0, end: 1, text: "Tom & <Jerry>" }]), />Tom &amp; &lt;Jerry&gt;</);
  // a short cue split in two: each clip ends by the next one's start, so two captions never show at once
  const short = [
    ...captionHtml([
      { start: 5, end: 5.5, text: "one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen" },
    ]).matchAll(/data-start="([\d.]+)" data-duration="([\d.]+)"/g),
  ].map((m) => [Number(m[1]), Number(m[2])]);
  assert.ok(short.length > 1, "split into more than one clip");
  for (let i = 1; i < short.length; i++) assert.ok(short[i - 1][0] + short[i - 1][1] <= short[i][0] + 1e-9, `clip ${i} runs into clip ${i + 1}`);
  // one word longer than a line (a URL) stays as it is, and never throws
  const url = "https://example.com/a/very/long/path/that/goes/past/one/line";
  assert.equal(fitCues([{ start: 0, end: 2, text: url }])[0].text, url);
});

test("check-setup: it runs only with a plan file, and prints the plan back", () => {
  const CS = path.resolve(import.meta.dirname, "../skills/media/edit-video/scripts/check-setup.mjs");
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "ev-plan-"));
  const run = (...a) => spawnSync(process.execPath, [CS, ...a], { cwd: tmp, encoding: "utf8", env: { ...process.env, HYPERFRAMES_VERSION: "0.10.11" } });
  try {
    // no plan: exit 4 and a plain message
    const none = run("--json");
    assert.equal(none.status, NO_PLAN);
    assert.match(none.stderr, /refusing to run: no plan yet.*PLAN\.md/);
    assert.equal(none.stdout, "");
    assert.equal(run("--plan", "PLAN.md").status, NO_PLAN);
    // a bad plan: no **Plan** line, or fewer than 3 numbered lines
    fs.writeFileSync(path.join(tmp, "PLAN.md"), "Plan\n1. a\n2. b\n3. c\n");
    const bad = run("--plan", "PLAN.md");
    assert.equal(bad.status, NO_PLAN);
    assert.match(bad.stderr, /is not a Plan block/);
    fs.writeFileSync(path.join(tmp, "PLAN.md"), "**Plan**\n\n1. a\n2. b\n");
    assert.equal(run("--plan", "PLAN.md").status, NO_PLAN);
    // a good plan, as a quote block with a BOM and Windows line ends (PowerShell): it passes and is printed back
    const plan = "\uFEFF> **Plan**\r\n>\r\n> 1. A training video for new staff.\r\n> 2. About 4 minutes, wide.\r\n> 3. 30 fps, about 10 minutes.\r\n";
    fs.writeFileSync(path.join(tmp, "PLAN.md"), plan);
    const good = run("--plan", "PLAN.md");
    assert.equal(good.status, 0, good.stderr);
    assert.match(
      good.stdout,
      /^Show this plan in the chat now, word for word, if you have not:\n\n\*\*Plan\*\*\n\n1\. A training video for new staff\.\n2\. About 4 minutes, wide\.\n3\. 30 fps/,
    );
    assert.match(good.stdout, /\nos: /);
    // with --json the plan goes to stderr, so stdout stays JSON
    const json = run("--plan", "PLAN.md", "--json");
    assert.equal(json.status, 0);
    assert.ok(JSON.parse(json.stdout).checks);
    assert.match(json.stderr, /Show this plan/);
    // --no-plan needs a reason, and then runs
    assert.equal(run("--no-plan").status, NO_PLAN);
    const skip = run("--no-plan", "the user asked for setup checks only");
    assert.equal(skip.status, 0);
    assert.match(skip.stdout, /plan: skipped \(--no-plan\)\. Tell the user why: the user asked for setup checks only/);
    assert.equal(planGate(["--plan", "x"], () => "**Plan**\n1) a\n2) b\n3) c").ok, true);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test("hf.mjs: a version not downloaded yet stops with exit 3 and says to ask; a web app's manifest.json is not a record", () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "hf-missing-"));
  try {
    fs.writeFileSync(path.join(tmp, "manifest.json"), '{"name":"a web app manifest"}');
    const cli = path.join(tmp, "cli.mjs");
    fs.writeFileSync(cli, 'console.error("npm error npx canceled due to missing packages and no YES option"); process.exit(1);\n');
    const r = runHf(tmp, ["--version"], { HYPERFRAMES_CLI: cli, HYPERFRAMES_VERSION: "1.0.0" });
    assert.equal(r.status, 3);
    assert.match(r.stderr, /not downloaded yet[\s\S]*Ask the user first/);
    assert.match(r.stderr, /not saved for the job/);
    assert.equal(readJson(path.join(tmp, "manifest.json")).hyperframes, undefined);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test("plan file and HyperFrames init: the plan goes to the work folder; init's agent files never do", () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "ev-plan-"));
  try {
    const work = path.join(tmp, "work");
    fs.mkdirSync(work);
    assert.equal(copyPlan(work, undefined, tmp), null);
    fs.writeFileSync(path.join(tmp, "PLAN.md"), "**Plan**");
    assert.equal(copyPlan(work, undefined, tmp), path.join(work, "PLAN.md"));
    fs.writeFileSync(path.join(tmp, "other.md"), "**Plan** 2");
    copyPlan(work, path.join(tmp, "other.md"), tmp);
    assert.equal(fs.readFileSync(path.join(work, "PLAN.md"), "utf8"), "**Plan** 2");
    // init's output: everything but CLAUDE.md and AGENTS.md, and nothing already there is replaced
    const made = path.join(tmp, "made");
    fs.mkdirSync(path.join(made, "assets"), { recursive: true });
    for (const f of ["index.html", "hyperframes.json", "package.json", "CLAUDE.md", "AGENTS.md", "assets/a.css"]) fs.writeFileSync(path.join(made, f), f);
    const to = path.join(work, "captions");
    assert.deepEqual(copyProject(made, to).sort(), ["assets", "hyperframes.json", "index.html", "package.json"]);
    assert.ok(!fs.existsSync(path.join(to, "CLAUDE.md")) && !fs.existsSync(path.join(to, "AGENTS.md")));
    assert.ok(fs.existsSync(path.join(to, "assets", "a.css")));
    assert.throws(() => copyProject(made, to), /already has/);
    // the job's version: from the manifest next to it, or the one above
    fs.writeFileSync(path.join(work, "manifest.json"), JSON.stringify({ hyperframes: "0.10.22" }));
    assert.equal(savedVersion(to), "0.10.22");
    assert.equal(savedVersion(tmp), null);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test("hf-init GSAP: HyperFrames' own copy is used, with no download and no ask", async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "hf-gsap-v-"));
  try {
    const mods = path.join(tmp, "npx", "node_modules");
    for (const v of ["3.14.2", "3.15.0"]) {
      const d = path.join(mods, "hyperframes", "dist", "vendor", "npm", `gsap@${v}`, "dist");
      fs.mkdirSync(d, { recursive: true });
      fs.writeFileSync(path.join(d, "gsap.min.js"), `/*! GSAP ${v} */` + "x".repeat(5000));
    }
    const found = vendoredGsap({ modules: () => [mods] });
    assert.deepEqual(
      found.map((g) => g.version),
      ["3.15.0", "3.14.2"],
    );
    const proj = path.join(tmp, "proj");
    fs.mkdirSync(proj);
    fs.writeFileSync(path.join(proj, "index.html"), '<script src="https://cdn.jsdelivr.net/npm/gsap@3.14.2/dist/gsap.min.js"></script>');
    const fetcher = async () => assert.fail("no download when HyperFrames has GSAP");
    const r = await localGsap(proj, { fetcher, vendored: () => found });
    assert.deepEqual([r.saved, r.linked, r.ask], [true, 1, null]);
    // the version the link names wins over the newest
    assert.match(fs.readFileSync(path.join(proj, "assets", "gsap.min.js"), "utf8"), /GSAP 3\.14\.2/);
    assert.equal(fs.readFileSync(path.join(proj, "index.html"), "utf8"), '<script src="assets/gsap.min.js"></script>');
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test("hf-init GSAP: with no HyperFrames copy, a CDN link is asked about first, then saved once into assets/ and linked from every page", async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "hf-gsap-"));
  try {
    const cdn = "https://cdn.jsdelivr.net/npm/gsap@3.15.0/dist/gsap.min.js";
    fs.mkdirSync(path.join(tmp, "compositions"));
    fs.writeFileSync(path.join(tmp, "index.html"), `<script src="${cdn}"></script>`);
    fs.writeFileSync(path.join(tmp, "compositions", "intro.html"), `<script defer src='${cdn}'></script>`);
    let calls = 0;
    const none = () => [];
    const fetcher = async (url) => {
      calls++;
      assert.equal(url, cdn);
      return { ok: true, status: 200, arrayBuffer: async () => Buffer.from("/*! GSAP 3.15.0 */" + "x".repeat(5000)) };
    };
    // no yes: nothing is fetched, and the note says what to ask
    const ask = await localGsap(tmp, { fetcher, vendored: none });
    assert.equal(calls, 0);
    assert.match(ask.ask, /about 70 KB, by GreenSock[\s\S]*--gsap --yes-download/);
    assert.ok(!fs.existsSync(path.join(tmp, "assets", "gsap.min.js")));
    // after a yes: one download, every page linked to the local copy
    const done = await localGsap(tmp, { download: true, fetcher, vendored: none });
    assert.deepEqual([done.saved, done.linked, calls], [true, 2, 1]);
    assert.equal(fs.readFileSync(path.join(tmp, "index.html"), "utf8"), '<script src="assets/gsap.min.js"></script>');
    assert.equal(fs.readFileSync(path.join(tmp, "compositions", "intro.html"), "utf8"), "<script defer src='../assets/gsap.min.js'></script>");
    // a new page later: linked to the copy already there, no second download
    fs.writeFileSync(path.join(tmp, "outro.html"), `<script src="${cdn}"></script>`);
    const again = await localGsap(tmp, { fetcher, vendored: none });
    assert.deepEqual([again.saved, again.linked, calls, again.ask], [false, 1, 1, null]);
    // something that is not GSAP is refused
    fs.rmSync(path.join(tmp, "assets"), { recursive: true });
    fs.writeFileSync(path.join(tmp, "index.html"), `<script src="${cdn}"></script>`);
    await assert.rejects(
      localGsap(tmp, { download: true, vendored: none, fetcher: async () => ({ ok: true, arrayBuffer: async () => Buffer.from("<html>blocked</html>") }) }),
      /did not return GSAP/,
    );
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test("tools already here: the newest HyperFrames downloaded is used, and a newer one is only offered", () => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "hf-cache-"));
  try {
    for (const [d, v] of [
      ["a1", "0.10.9"],
      ["b2", "0.10.22"],
      ["c3", "0.9.72"],
    ]) {
      fs.mkdirSync(path.join(home, ".npm", "_npx", d, "node_modules", "hyperframes"), { recursive: true });
      fs.writeFileSync(path.join(home, ".npm", "_npx", d, "node_modules", "hyperframes", "package.json"), JSON.stringify({ version: v }));
    }
    const env = {};
    assert.deepEqual(hfCached({ env, platform: "darwin", home }), ["0.10.22", "0.10.9", "0.9.72"]);
    const cached = () => hfCached({ env, platform: "darwin", home });
    // a person with HyperFrames is not asked again because a release came out
    assert.equal(hfVersion({ env, view: () => "0.10.23", cached }), "0.10.22");
    assert.deepEqual(hfUpdate({ env, view: () => "0.10.23", cached }), { have: "0.10.22", latest: "0.10.23" });
    assert.equal(hfUpdate({ env, view: () => "0.10.22", cached }), null);
    assert.equal(hfUpdate({ env, view: () => null, cached }), null, "offline: no offer");
    assert.equal(hfUpdate({ env, view: () => "0.10.23", cached: () => [] }), null, "none here: it is an install, not an update");
    assert.ok(newerFirst("0.10.23", "0.10.9") < 0 && newerFirst("1.0.0", "1.0.0") === 0);
    // brew and npm updates, from one quick lookup each
    const sh = (cmd, args) =>
      cmd === "brew"
        ? JSON.stringify({
            formulae: [
              { name: "ffmpeg", installed_versions: ["9.0.2_1"], current_version: "9.1" },
              { name: "wget", installed_versions: ["1"], current_version: "2" },
            ],
          })
        : JSON.stringify({ dependencies: { "@playwright/cli": { version: "0.1.0" } } });
    const ups = updateChecks({ os: "macos" }, { pwVersion: "1.60.0", hf: () => null, view: () => "0.2.0", sh });
    assert.deepEqual(ups, [
      { tool: "playwright", have: "0.1.0", latest: "0.2.0" },
      { tool: "ffmpeg", have: "9.0.2_1", latest: "9.1" },
    ]);
    // an update runs the upgrade form of the same command
    assert.deepEqual(updateEntry({ run: ["brew", "install", "ffmpeg"] }).run, ["brew", "upgrade", "ffmpeg"]);
    assert.deepEqual(updateEntry({ run: ["winget", "install", "-e", "--id", "Gyan.FFmpeg"] }).run, ["winget", "upgrade", "-e", "--id", "Gyan.FFmpeg"]);
    assert.deepEqual(updateEntry({ run: ["npm", "install", "-g", "@playwright/cli@latest"] }).run, ["npm", "install", "-g", "@playwright/cli@latest"]);
  } finally {
    fs.rmSync(home, { recursive: true, force: true });
  }
});

test("setup: the workspace goes next to the app folder, even a plain HTML one; --workspace is that exact folder", () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "dv-setup-"));
  try {
    const app = path.join(tmp, "app");
    fs.mkdirSync(app);
    fs.writeFileSync(path.join(app, "index.html"), "<html></html>");
    assert.ok(isAppFolder(app));
    assert.equal(workspacePath(app, "order-approvals"), path.join(tmp, "order-approvals"));
    assert.equal(workspacePath(app), path.join(tmp, "app-demo-video"));
    assert.equal(resolveWorkspace(parseArgs([app, "--name", "order-approvals"])), path.join(tmp, "order-approvals"));
    // the folder the user named is the workspace: no name nested inside it
    const ws = path.join(tmp, "exporter-demo-video");
    assert.equal(resolveWorkspace(parseArgs(["--workspace", ws])), ws);
    assert.equal(resolveWorkspace(parseArgs(["--workspace", ws, app])), ws);
    assert.equal(parseArgs(["--workspace", ws, app]).app, app);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test("setup: rejects unclear arguments instead of guessing", () => {
  assert.throws(() => parseArgs(["/a", "name", "extra"]), /--name/);
  assert.throws(() => parseArgs(["--bogus"]), /unknown option: --bogus/);
  assert.throws(() => parseArgs(["/a", "--name"]), /needs a value/);
  assert.throws(() => parseArgs(["/a", "--name", "x", "--workspace", "/b"]), /not both/);
  assert.throws(() => parseArgs(["/a", "--name", "x/y"]), /not a path/);
  assert.throws(() => parseArgs([]), /app folder/);
  assert.throws(() => parseArgs(["/a", "--name", "."]), /real folder name/);
  assert.throws(() => parseArgs(["/a", "--name", ".."]), /real folder name/);
  assert.equal(parseArgs(["--help"]).help, true);
  assert.equal(parseArgs(["-h", "--bogus-ignored-after-help"]).help, true);
});

test("setup: a workspace whose demo-video.json names another app is refused, and nothing is copied into it", () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "dv-other-"));
  try {
    const appA = path.join(tmp, "a");
    const appB = path.join(tmp, "b");
    const ws = path.join(tmp, "shared-ws");
    for (const d of [appA, appB, ws]) fs.mkdirSync(d);
    fs.writeFileSync(path.join(appB, "package.json"), "{}");
    fs.writeFileSync(path.join(ws, "demo-video.json"), "﻿" + JSON.stringify({ app: appA, hyperframes: "0.10.11" }));
    assert.equal(otherApp(ws, appB), appA);
    assert.equal(otherApp(ws, appA), null);
    assert.equal(otherApp(ws, null), null); // --workspace alone: a website with no code here
    const r = spawnSync(process.execPath, [path.join(DV, "setup.mjs"), "--workspace", ws, appB], { encoding: "utf8" });
    assert.equal(r.status, 1);
    assert.match(r.stderr, /workspace of another app/);
    assert.deepEqual(fs.readdirSync(ws), ["demo-video.json"]);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test("setup: --workspace must be new, empty or a workspace, and never the app folder", () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "dv-setup-"));
  try {
    const app = path.join(tmp, "app");
    fs.mkdirSync(app);
    fs.writeFileSync(path.join(app, "index.html"), "<html></html>");
    assert.throws(() => parseArgs(["--workspace", app, app]), /app folder itself/);
    assert.throws(() => parseArgs(["--workspace", app]), /not a demo workspace/);
    const empty = path.join(tmp, "empty");
    fs.mkdirSync(empty);
    fs.writeFileSync(path.join(empty, ".DS_Store"), "");
    assert.equal(parseArgs(["--workspace", empty]).workspace, empty);
    assert.equal(parseArgs(["--workspace", path.join(tmp, "new")]).workspace, path.join(tmp, "new"));
    const old = path.join(tmp, "old");
    fs.mkdirSync(old);
    fs.writeFileSync(path.join(old, "demo-video.json"), "{}");
    fs.writeFileSync(path.join(old, "REVIEW.md"), "");
    assert.equal(parseArgs(["--workspace", old, app]).workspace, old);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test("setup: a demo-video.json that will not parse stops setup and stays as it was", () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "dv-setup-"));
  try {
    const cfg = path.join(tmp, "demo-video.json");
    assert.deepEqual(readConfig(cfg, "/a"), { app: "/a" });
    fs.writeFileSync(cfg, '\uFEFF{"app":"/a","hyperframes":"0.10.11"}');
    assert.deepEqual(readConfig(cfg), { app: "/a", hyperframes: "0.10.11" });
    fs.writeFileSync(cfg, '{"app": "/a",');
    assert.throws(() => readConfig(cfg), /not valid JSON/);
    const r = spawnSync(process.execPath, [path.join(DV, "setup.mjs"), "--workspace", tmp], { encoding: "utf8" });
    assert.equal(r.status, 1);
    assert.match(r.stderr, /not valid JSON/);
    assert.equal(fs.readFileSync(cfg, "utf8"), '{"app": "/a",');
    assert.deepEqual(fs.readdirSync(tmp), ["demo-video.json"]);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test("setup: --help and -h print the usage and make nothing", () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "dv-setup-"));
  try {
    for (const flag of ["--help", "-h"]) {
      const r = spawnSync(process.execPath, [path.join(DV, "setup.mjs"), flag], { cwd: tmp, encoding: "utf8" });
      assert.equal(r.status, 0);
      assert.match(r.stdout, /usage:/);
    }
    const bad = spawnSync(process.execPath, [path.join(DV, "setup.mjs"), "--bogus"], { cwd: tmp, encoding: "utf8" });
    assert.equal(bad.status, 1);
    assert.deepEqual(fs.readdirSync(tmp), []);
    assert.ok(!fs.readdirSync(path.dirname(tmp)).some((f) => f.startsWith("--")));
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test("final.mjs: no final render before a critic round, or with a P0 or P1 still open", () => {
  assert.equal(reviewStatus("").ok, false);
  assert.match(gate(reviewStatus(""), null), /no critic round/);
  const open = reviewStatus("# Review\n\n## Round 1\n- P1 · t=12.3s · form zoom crops the list → widen the rect\n- P2 · t=3s · polish");
  assert.deepEqual([open.rounds, open.open.length, open.ok], [1, 1, false]);
  assert.match(gate(open, null), /not marked fixed or told/);
  const done = reviewStatus(
    "## Round 1\n- P1 · t=12.3s · zoom crops the list · fixed\n- P0 · t=20s · caption over the ID · told\n## Round 2\n- P2 · t=1s · polish",
  );
  assert.deepEqual([done.rounds, done.ok], [2, true]);
  assert.equal(gate(done, null), null);
  // the override renders anyway, and says why
  assert.equal(gate(reviewStatus(""), "the user said skip it"), null);
  assert.deepEqual(finalArgs(["renders/x.mp4", "--skip-review", "asked"]), {
    out: "renders/x.mp4",
    fps: "60",
    bitrate: "14M",
    skip: "asked",
    yesDownload: false,
  });
  assert.equal(finalArgs(["--yes-download"]).yesDownload, true);
  assert.throws(() => finalArgs(["--skip-review"]), /needs a value/);
});

test("final.mjs: bold and numbered notes count, and only fixed or told at the end closes one", () => {
  const open = (line) => reviewStatus(`## Round 1\n${line}`).open.length;
  assert.equal(open("- P1 · caption is not fixed to the value → pin it"), 1);
  assert.equal(open("- **P0** · broken"), 1);
  assert.equal(open("1. P0 · broken"), 1);
  assert.equal(open("* P1 · zoom crops the list · fixed."), 0);
  assert.equal(open("- **P0** · broken · told"), 0);
  assert.equal(open("2. P1 · broken · Fixed"), 0);
  assert.equal(open("- P2 · polish"), 0);
});

// A workspace with an open-and-shut review, for the steps after the gate.
function finalWorkspace(cfg) {
  const ws = fs.mkdtempSync(path.join(os.tmpdir(), "dv-final-"));
  fs.mkdirSync(path.join(ws, "recorder"));
  for (const f of ["final.mjs", "transcribe.mjs", "tool-path.mjs", "read-json.mjs"]) fs.copyFileSync(path.join(DV, f), path.join(ws, "recorder", f));
  fs.writeFileSync(path.join(ws, "demo-video.json"), JSON.stringify(cfg));
  fs.writeFileSync(path.join(ws, "REVIEW.md"), "## Round 1\n- P1 · zoom crops the list · fixed\n");
  return ws;
}

test("final.mjs: a HyperFrames not downloaded yet stops with the download note (exit 3); a missing version is saved", () => {
  const ws = finalWorkspace({ app: null });
  try {
    // a stand-in CLI that answers like npx --no for a package not downloaded yet
    const fake = path.join(ws, "fake-cli.mjs");
    fs.writeFileSync(fake, 'console.error("npm error npx canceled due to missing packages and no YES option: [\\"hyperframes@9.9.9\\"]"); process.exit(1);\n');
    const r = spawnSync(process.execPath, [path.join(ws, "recorder", "final.mjs")], {
      encoding: "utf8",
      env: { ...process.env, HYPERFRAMES_CLI: fake, HYPERFRAMES_VERSION: "9.9.9" },
    });
    assert.equal(r.status, 3);
    assert.match(r.stderr, /HyperFrames 9\.9\.9 is not downloaded yet[\s\S]*Ask the user first/);
    assert.equal(JSON.parse(fs.readFileSync(path.join(ws, "demo-video.json"), "utf8")).hyperframes, "9.9.9");
  } finally {
    fs.rmSync(ws, { recursive: true, force: true });
  }
});

test("final.mjs refuses to render in a workspace with no review", () => {
  const ws = fs.mkdtempSync(path.join(os.tmpdir(), "dv-final-"));
  try {
    fs.mkdirSync(path.join(ws, "recorder"));
    for (const f of ["final.mjs", "transcribe.mjs", "tool-path.mjs", "read-json.mjs"]) fs.copyFileSync(path.join(DV, f), path.join(ws, "recorder", f));
    fs.writeFileSync(path.join(ws, "demo-video.json"), JSON.stringify({ app: null, hyperframes: "0.10.11" }));
    const r = spawnSync(process.execPath, [path.join(ws, "recorder", "final.mjs")], { encoding: "utf8" });
    assert.equal(r.status, 2);
    assert.match(r.stderr, /refusing to render: no critic round/);
  } finally {
    fs.rmSync(ws, { recursive: true, force: true });
  }
});

test("setup: the plan file is copied into the workspace as PLAN.md", () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "dv-setup-"));
  const env = { ...process.env, HYPERFRAMES_VERSION: "0.10.11" };
  try {
    fs.writeFileSync(path.join(tmp, "PLAN.md"), "**Plan**\n1. a\n2. b\n3. c\n");
    const ws = path.join(tmp, "ws");
    const r = spawnSync(process.execPath, [path.join(DV, "setup.mjs"), "--workspace", ws], { cwd: tmp, encoding: "utf8", env });
    assert.equal(r.status, 0, r.stderr);
    assert.equal(fs.readFileSync(path.join(ws, "PLAN.md"), "utf8"), "**Plan**\n1. a\n2. b\n3. c\n");
    fs.writeFileSync(path.join(tmp, "mine.md"), "**Plan** 2");
    const again = spawnSync(process.execPath, [path.join(DV, "setup.mjs"), "--workspace", ws, "--plan", path.join(tmp, "mine.md")], {
      cwd: ws,
      encoding: "utf8",
      env,
    });
    assert.equal(again.status, 0, again.stderr);
    assert.equal(fs.readFileSync(path.join(ws, "PLAN.md"), "utf8"), "**Plan** 2");
    assert.equal(parseArgs(["--workspace", ws, "--plan", "PLAN.md"]).plan, path.resolve("PLAN.md"));
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test("Codex's macOS sandbox: never the Chrome app (it crashes with a dialog); a headless shell, or a plain stop", async () => {
  const { guiBlocked, headlessShell, sandboxBrowserEnv } = await import(path.join(DV, "transcribe.mjs"));
  const { launchBrowser, SANDBOX_NO_BROWSER } = await import(path.join(DV, "find-playwright.mjs"));
  assert.equal(guiBlocked({ CODEX_SANDBOX: "seatbelt" }, "darwin"), true);
  assert.equal(guiBlocked({ CODEX_SANDBOX: "seatbelt" }, "linux"), false);
  assert.equal(guiBlocked({}, "darwin"), false);
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "dv-shell-"));
  const saved = { ...process.env };
  try {
    assert.equal(headlessShell({ env: {}, home }), null);
    const shell = path.join(
      home,
      ".cache",
      "hyperframes",
      "chrome",
      "chrome-headless-shell",
      "mac_arm-158.0.1",
      "chrome-headless-shell-mac-arm64",
      "chrome-headless-shell",
    );
    fs.mkdirSync(path.dirname(shell), { recursive: true });
    fs.writeFileSync(shell, "");
    assert.equal(headlessShell({ env: {}, home }), shell);
    if (process.platform === "darwin") {
      process.env.CODEX_SANDBOX = "seatbelt";
      process.env.HYPERFRAMES_BROWSER_PATH = shell;
      assert.deepEqual(sandboxBrowserEnv(), {}, "a path the user set is kept");
      const calls = [];
      const chromium = { launch: async (o) => (calls.push(o), { version: () => "1" }) };
      const r = await launchBrowser(chromium, { headless: true });
      assert.deepEqual([r.channel, calls.length, calls[0].executablePath, calls[0].channel], [null, 1, shell, undefined], "no channel: never the Chrome app");
      delete process.env.HYPERFRAMES_BROWSER_PATH;
      process.env.HOME = path.join(home, "empty");
      await assert.rejects(launchBrowser(chromium, { headless: true }), (e) => e.message === SANDBOX_NO_BROWSER);
    }
  } finally {
    for (const k of ["CODEX_SANDBOX", "HYPERFRAMES_BROWSER_PATH", "HOME"])
      if (saved[k] === undefined) delete process.env[k];
      else process.env[k] = saved[k];
    fs.rmSync(home, { recursive: true, force: true });
  }
});

test("recommendFps: strong machines get 60 fps, light ones 30", () => {
  assert.equal(recommendFps({ cores: 14, ramGb: 48, appleSilicon: true }).fps, 60); // MacBook Pro, Apple M4 Pro
  assert.equal(recommendFps({ cores: 2, ramGb: 16, appleSilicon: false }).fps, 30); // 2 vCPU cloud machine
  assert.equal(recommendFps({ cores: 4, ramGb: 8, appleSilicon: false }).fps, 30); // small laptop
});
test("recommendFps: edit-video keeps the footage's frame rate, unless it is 60 on a light machine", () => {
  assert.equal(recommendFps({ cores: 14, ramGb: 48, sourceFps: 30 }).fps, 30);
  assert.equal(recommendFps({ cores: 14, ramGb: 48, sourceFps: 60 }).fps, 60);
  assert.equal(recommendFps({ cores: 2, ramGb: 16, sourceFps: 25 }).fps, 25);
  assert.equal(recommendFps({ cores: 2, ramGb: 16, sourceFps: 60 }).fps, 30);
  assert.equal(recommendFps({ cores: 14, ramGb: 48, sourceFps: 120 }).fps, 60, "at most 60");
  assert.match(recommendFps({ cores: 14, ramGb: 48, sourceFps: 120 }).why, /at most 60/);
});
