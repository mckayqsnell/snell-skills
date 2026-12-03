#!/usr/bin/env node
// sync-shared.mjs: copy the files several skills share (tool notes, OS setup, helper scripts) from shared/ into
// every skill that uses them, so each skill still works when it is installed alone.
//
// shared/<group>/ mirrors a skill folder: shared/media/os/linux.md is copied to <skill>/os/linux.md in every skill
// that shared/sync.config.json lists for the "media" group. Each shared file starts with a marker line naming its
// source ("Synced from shared/<group>/<path> ..."), so a copy says where to edit it, and a copy whose source is gone
// is found and removed.
//
// Usage:
//   node scripts/sync-shared.mjs            update every copy
//   node scripts/sync-shared.mjs --check    compare only; change nothing
//   add --verbose to list every file, or --quiet to print only problems
//
// Exit codes: 0 everything matches (or was updated), 1 a copy differs (--check) or an update failed,
// 2 bad arguments or bad config.
import { randomBytes } from "node:crypto";
import { chmod, mkdir, readFile, readdir, realpath, rename, rm, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { EXIT, KitError, compare, exists, makeLogger, snapshot, validateTargets } from "./sync-kit.mjs";

const CONFIG = "shared/sync.config.json";
// The first line of every shared file: `<!-- Synced from shared/<group>/<path> by pnpm run shared: edit it there. -->`
// in Markdown, `// Synced from ...` in a script.
const MARKER = /^(?:<!--|\/\/) Synced from shared\/[\w-]+\/\S+ by pnpm run shared: edit it there\./;
export const markerFor = (group, rel) => {
  const text = `Synced from shared/${group}/${rel} by pnpm run shared: edit it there.`;
  return rel.endsWith(".md") ? `<!-- ${text} -->` : `// ${text}`;
};
const firstLine = async (file) => (await readFile(file, "utf8")).split(/\r?\n/, 1)[0];
// Only these file types can carry the marker line as a comment.
const SYNCABLE = /\.(md|mjs|js)$/;

// Read the config and every group's files: [{ name, files: Map<rel, { hash, exec }>, targets }].
async function loadShared(root) {
  const configPath = join(root, CONFIG);
  let config;
  try {
    config = JSON.parse(await readFile(configPath, "utf8"));
  } catch (e) {
    throw new KitError(e instanceof SyntaxError ? `${CONFIG} is not valid JSON: ${e.message}` : `cannot read ${CONFIG} (${e.code ?? e.message})`);
  }
  const listed = config?.groups;
  if (!listed || typeof listed !== "object" || Array.isArray(listed) || !Object.keys(listed).length) {
    throw new KitError(`${CONFIG} needs a non-empty "groups" object: { "<group>": ["skills/<group>/<name>", ...] }`);
  }
  const folders = (await readdir(join(root, "shared"), { withFileTypes: true })).filter((d) => d.isDirectory()).map((d) => d.name);
  const unlisted = folders.filter((f) => !(f in listed));
  if (unlisted.length) throw new KitError(`shared/${unlisted.join(", shared/")} is not in ${CONFIG}, so it would never be synced`);

  const groups = [];
  for (const [name, list] of Object.entries(listed)) {
    if (!/^[\w-]+$/.test(name) || !folders.includes(name)) throw new KitError(`group "${name}" in ${CONFIG} has no shared/${name}/ folder`);
    if (!Array.isArray(list) || !list.length) throw new KitError(`group "${name}" needs a non-empty list of skills`);
    const files = await snapshot(join(root, "shared", name));
    if (!files.size) throw new KitError(`shared/${name}/ holds no files`);
    for (const rel of files.keys()) {
      if (!SYNCABLE.test(rel)) throw new KitError(`shared/${name}/${rel}: only .md, .mjs and .js files can carry the marker line`);
      const want = markerFor(name, rel);
      if ((await firstLine(join(root, "shared", name, rel))) !== want) throw new KitError(`shared/${name}/${rel} must start with this line:\n${want}`);
    }
    groups.push({ name, files, targets: await validateTargets(root, list) });
  }

  // Two groups may share a skill, but never a file in it.
  const owner = new Map();
  for (const g of groups) for (const t of g.targets) for (const rel of g.files.keys()) {
    const key = `${t.rel}/${rel}`;
    if (owner.has(key)) throw new KitError(`${key} comes from both shared/${owner.get(key)}/ and shared/${g.name}/`);
    owner.set(key, g.name);
  }
  return groups;
}

// Every skill in the repo, with the shared files it should hold: Map<skillRel, { dir, want: Map<rel, {group, hash, exec}> }>.
// Skills no group lists are checked too (want is empty), so copies left behind in them count as stale.
async function plan(root, groups) {
  const skills = new Map();
  const top = join(root, "skills");
  const sorted = async (dir) => (await readdir(dir, { withFileTypes: true })).sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
  for (const g of (await exists(top)) ? await sorted(top) : []) {
    if (!g.isDirectory()) continue;
    for (const n of await sorted(join(top, g.name))) {
      const dir = join(top, g.name, n.name);
      if (n.isDirectory() && (await exists(join(dir, "SKILL.md")))) skills.set(`skills/${g.name}/${n.name}`, { dir, want: new Map() });
    }
  }
  for (const g of groups) for (const t of g.targets) {
    if (!skills.has(t.rel)) skills.set(t.rel, { dir: t.dir, want: new Map() });
    for (const [rel, f] of g.files) skills.get(t.rel).want.set(rel, { ...f, group: g.name });
  }
  return skills;
}

// Files in a skill that carry a shared marker but are no longer wanted there (the source was renamed or removed,
// or the skill left the group). Built kits are skipped.
async function stale(dir, want, have) {
  const out = [];
  for (const rel of have.keys()) {
    if (want.has(rel) || rel.startsWith("kit/") || !SYNCABLE.test(rel)) continue;
    if (MARKER.test(await firstLine(join(dir, rel)))) out.push(rel);
  }
  return out.sort();
}

// Write one file so a reader never sees half of it: a temp file next to it, then a rename.
async function put(from, to, exec) {
  const tmp = `${to}.sync-${randomBytes(4).toString("hex")}`;
  try {
    await writeFile(tmp, await readFile(from));
    await chmod(tmp, exec ? 0o755 : 0o644);
    await rename(tmp, to);
  } catch (e) {
    await rm(tmp, { force: true }).catch(() => {});
    throw new KitError(`could not write ${to}: ${e.message}`, EXIT.DRIFT);
  }
}

export async function run(argv, { root: rootIn, log: logIn } = {}) {
  let values;
  try {
    ({ values } = parseArgs({
      args: argv,
      options: { check: { type: "boolean" }, verbose: { type: "boolean" }, quiet: { type: "boolean" }, help: { type: "boolean", short: "h" } },
      strict: true,
      allowPositionals: false,
    }));
  } catch (e) {
    (logIn ?? makeLogger({ name: "sync-shared" })).error(`${e.message}. Usage: sync-shared.mjs [--check] [--verbose | --quiet]`);
    return EXIT.USAGE;
  }
  const log = logIn ?? makeLogger({ ...values, name: "sync-shared" });
  if (values.help) {
    log.info("usage: node scripts/sync-shared.mjs [--check] [--verbose | --quiet]");
    return EXIT.OK;
  }
  if (values.verbose && values.quiet) {
    log.error("--verbose and --quiet can't be used together");
    return EXIT.USAGE;
  }

  try {
    const root = await realpath(rootIn ?? join(dirname(fileURLToPath(import.meta.url)), ".."));
    const skills = await plan(root, await loadShared(root));
    let drift = 0, updated = 0, same = 0;
    for (const [rel, { dir, want }] of skills) {
      const have = await snapshot(dir);
      const diff = compare(want, new Map([...have].filter(([f]) => want.has(f))));
      for (const list of [diff.added, diff.changed]) list.sort();
      const gone = await stale(dir, want, have);
      if (diff.same && !gone.length) {
        if (want.size) {
          same++;
          log.info(`✅ ${rel} is up to date (${want.size} shared files)`);
        }
        continue;
      }
      const what = [diff.added.length && `missing: ${diff.added.join(", ")}`, diff.changed.length && `changed: ${diff.changed.join(", ")}`,
        gone.length && `stale: ${gone.join(", ")}`].filter(Boolean).join("; ");
      if (values.check) {
        drift++;
        log.error(`${rel} differs from shared/ (${what})`);
        continue;
      }
      // A file at a shared path without the marker is the skill's own: never overwrite it.
      for (const f of diff.changed.map((c) => c.replace(/ \(executable bit\)$/, ""))) {
        if (!MARKER.test(await firstLine(join(dir, ...f.split("/"))))) {
          throw new KitError(`${rel}/${f} has no marker line, so it is the skill's own file: rename it or the file in shared/ (a copy you edited by hand: delete it, then sync)`);
        }
      }
      for (const f of [...diff.added, ...diff.changed.map((c) => c.replace(/ \(executable bit\)$/, ""))]) {
        const w = want.get(f);
        const to = join(dir, ...f.split("/"));
        await mkdir(dirname(to), { recursive: true });
        await put(join(root, "shared", w.group, ...f.split("/")), to, w.exec);
        log.detail(`${rel}/${f}`);
      }
      for (const f of gone) {
        await rm(join(dir, ...f.split("/")));
        log.detail(`removed ${rel}/${f}`);
      }
      updated++;
      log.info(`✏️  ${rel} updated (${what})`);
    }
    if (values.check && drift) {
      log.error(`${drift} skills are out of date. Run: pnpm run shared   (never edit a shared copy in a skill; edit shared/)`);
      return EXIT.DRIFT;
    }
    log.info(values.check ? `✅ all ${same} skills that use shared/ match it` : `✅ done: ${updated} updated, ${same} already up to date`);
    return EXIT.OK;
  } catch (e) {
    if (e instanceof KitError) {
      log.error(e.message);
      return e.code;
    }
    log.error(`unexpected error: ${e.stack ?? e}`);
    return EXIT.DRIFT;
  }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === (await realpath(process.argv[1]).catch(() => process.argv[1]))) {
  process.exitCode = await run(process.argv.slice(2));
}
