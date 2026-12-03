// Tests for sync-shared.mjs. Run: node --test scripts/   (check.sh runs them too)
// Each test builds a tiny fake repo in a scratch folder, so it never touches this repo's skills.
import assert from "node:assert/strict";
import { chmod, mkdir, mkdtemp, readFile, rm, stat, writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterEach, beforeEach, describe, it } from "node:test";
import { EXIT } from "./sync-kit.mjs";
import { markerFor, run } from "./sync-shared.mjs";

let root;
let logs;
const log = {
  info: (m) => logs.push(`info ${m}`),
  detail: (m) => logs.push(`detail ${m}`),
  warn: (m) => logs.push(`warn ${m}`),
  error: (m) => logs.push(`error ${m}`),
};
const said = (re) => logs.some((l) => re.test(l));
const go = (args = []) => run(args, { root, log });

async function put(rel, text) {
  await mkdir(dirname(join(root, rel)), { recursive: true });
  await writeFile(join(root, rel), text);
}
const shared = (group, rel, body = "body\n") => put(`shared/${group}/${rel}`, `${markerFor(group, rel)}\n${body}`);
const config = (groups) => put("shared/sync.config.json", JSON.stringify({ groups }));

beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), "sync-shared-test-"));
  logs = [];
  for (const s of ["skills/g/a", "skills/g/b"]) await put(`${s}/SKILL.md`, "---\nname: x\n---\n");
  await shared("common", "tools/install.md");
  await shared("media", "os/linux.md");
  await shared("media", "scripts/tool.mjs", "export const x = 1;\n");
  await config({ common: ["skills/g/a", "skills/g/b"], media: ["skills/g/a"] });
});
afterEach(async () => {
  await rm(root, { recursive: true, force: true });
});

describe("sync, then check", () => {
  it("copies each group's files into its skills, and the check then passes", async () => {
    assert.equal(await go(["--check"]), EXIT.DRIFT);
    assert.equal(await go(), EXIT.OK);
    for (const f of ["skills/g/a/tools/install.md", "skills/g/a/os/linux.md", "skills/g/a/scripts/tool.mjs", "skills/g/b/tools/install.md"]) assert.ok(existsSync(join(root, f)), f);
    assert.ok(!existsSync(join(root, "skills/g/b/os/linux.md")));
    logs = [];
    assert.equal(await go(["--check"]), EXIT.OK);
    assert.ok(said(/all 2 skills that use shared\/ match/));
  });

  it("keeps a skill's own files", async () => {
    await put("skills/g/a/scripts/own.mjs", "// mine\n");
    await go();
    assert.equal(await readFile(join(root, "skills/g/a/scripts/own.mjs"), "utf8"), "// mine\n");
  });

  it("refuses to overwrite a skill's own file at a shared path", async () => {
    await put("skills/g/a/tools/install.md", "# my own notes\n");
    assert.equal(await go(), EXIT.USAGE);
    assert.ok(said(/skills\/g\/a\/tools\/install\.md has no marker line/));
    assert.equal(await readFile(join(root, "skills/g/a/tools/install.md"), "utf8"), "# my own notes\n");
  });

  it("reads a marker line that ends in CRLF", async () => {
    await put("shared/media/os/macos.md", `${markerFor("media", "os/macos.md")}\r\n# macOS\r\n`);
    assert.equal(await go(), EXIT.OK);
    assert.equal(await go(["--check"]), EXIT.OK);
  });

  it("copies the executable bit", async () => {
    await chmod(join(root, "shared/media/scripts/tool.mjs"), 0o755);
    await go();
    assert.ok((await stat(join(root, "skills/g/a/scripts/tool.mjs"))).mode & 0o100);
  });
});

describe("check finds drift and writes nothing", () => {
  beforeEach(async () => { await go(); logs = []; });

  it("a hand edit in a copy", async () => {
    await writeFile(join(root, "skills/g/b/tools/install.md"), "edited by hand\n");
    assert.equal(await go(["--check"]), EXIT.DRIFT);
    assert.ok(said(/skills\/g\/b differs .*changed: tools\/install\.md/));
    assert.equal(await readFile(join(root, "skills/g/b/tools/install.md"), "utf8"), "edited by hand\n");
  });

  it("a copy whose source was removed, and sync deletes it", async () => {
    await rm(join(root, "shared/media/os/linux.md"));
    assert.equal(await go(["--check"]), EXIT.DRIFT);
    assert.ok(said(/stale: os\/linux\.md/));
    assert.equal(await go(), EXIT.OK);
    assert.ok(!existsSync(join(root, "skills/g/a/os/linux.md")));
  });

  it("a skill that left a group", async () => {
    await config({ common: ["skills/g/a"], media: ["skills/g/a"] });
    assert.equal(await go(["--check"]), EXIT.DRIFT); // b is in no group now, but its old copy is still found
    assert.ok(said(/skills\/g\/b differs .*stale: tools\/install\.md/));
    await config({ common: ["skills/g/a", "skills/g/b"], media: ["skills/g/b"] });
    assert.equal(await go(["--check"]), EXIT.DRIFT);
    assert.ok(said(/skills\/g\/a differs .*stale: os\/linux\.md, scripts\/tool\.mjs/));
  });
});

describe("bad sources and config are refused", () => {
  it("a shared file without its marker line", async () => {
    await put("shared/media/os/macos.md", "# macOS\n");
    assert.equal(await go(), EXIT.USAGE);
    assert.ok(said(/shared\/media\/os\/macos\.md must start with this line/));
  });

  it("a marker naming another path", async () => {
    await put("shared/media/os/macos.md", `${markerFor("media", "os/linux.md")}\n`);
    assert.equal(await go(), EXIT.USAGE);
  });

  it("a file type that can't carry the marker", async () => {
    await put("shared/media/scripts/x.py", "# python\n");
    assert.equal(await go(), EXIT.USAGE);
    assert.ok(said(/only \.md, \.mjs and \.js files/));
  });

  it("a shared folder the config doesn't list", async () => {
    await shared("extra", "x.md");
    assert.equal(await go(), EXIT.USAGE);
    assert.ok(said(/shared\/extra is not in/));
  });

  it("a group with no folder", async () => {
    await config({ common: ["skills/g/a"], media: ["skills/g/a"], nope: ["skills/g/a"] });
    assert.equal(await go(), EXIT.USAGE);
    assert.ok(said(/no shared\/nope\/ folder/));
  });

  it("two groups writing the same file into one skill", async () => {
    await shared("media", "tools/install.md");
    assert.equal(await go(), EXIT.USAGE);
    assert.ok(said(/comes from both/));
  });

  it("a target that is not a skill", async () => {
    await config({ common: ["skills/g/nope"], media: ["skills/g/a"] });
    assert.equal(await go(), EXIT.USAGE);
    assert.ok(said(/does not exist/));
  });

  it("broken JSON", async () => {
    await put("shared/sync.config.json", "{ groups: ");
    assert.equal(await go(), EXIT.USAGE);
    assert.ok(said(/not valid JSON/));
  });

  it("an unknown flag", async () => {
    assert.equal(await go(["--bogus"]), EXIT.USAGE);
  });
});
