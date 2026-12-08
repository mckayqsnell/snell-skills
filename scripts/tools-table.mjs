#!/usr/bin/env node
// tools-table.mjs: writes the table in shared/media/tools/tools.md from TOOLS in shared/media/scripts/tools.mjs, so
// the facts a user reads and the commands install.mjs runs never drift apart.
//   node scripts/tools-table.mjs           rewrite the table (then run pnpm run shared)
//   node scripts/tools-table.mjs --check   change nothing; exit 1 if the table is out of date
// The table sits between the two marker comments in tools.md. Everything else in the file is left alone.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const TOOLS_FILE = path.join(ROOT, "shared/media/scripts/tools.mjs");
const MD_FILE = path.join(ROOT, "shared/media/tools/tools.md");
export const START = "<!-- tools-table:start (made by pnpm run tools-table from scripts/tools.mjs: edit that file) -->";
export const END = "<!-- tools-table:end -->";
const OSES = ["windows", "macos", "linux"];

const cellEscape = (s) => String(s).replace(/\|/g, (m, i, all) => (all[i - 1] === "\\" ? m : "\\|"));
const quote = (a) => (/^[\w@%+=:,./-]+$/.test(a) ? a : `"${a}"`);

// One OS cell: the entry's own cell text, else the command and its note, else the text.
function osCell(t, os) {
  const e = (t.install || {})[os];
  if (e === "same") return "same";
  if (!e) return "not available";
  if (e.cell) return e.cell;
  if (e.run) return `\`${e.run.map(quote).join(" ")}\`${e.after ? ` (${e.after})` : ""}`;
  return e.text || "not available";
}

export function table(tools) {
  const head = ["Tool", "What, why", "Skill", "Windows (PowerShell)", "macOS", "Linux", "Maker, link", "License", "Trust"];
  const rows = Object.values(tools)
    .filter((t) => t.table !== false)
    .map((t) => [`**${t.name}**${t.nameNote ? ` ${t.nameNote}` : ""}`, t.short, t.skill, ...OSES.map((os) => osCell(t, os)), t.maker, t.licenseCell || t.license, t.trust]);
  const line = (cells) => `| ${cells.map(cellEscape).join(" | ")} |`;
  return [line(head), `|${head.map(() => "---").join("|")}|`, ...rows.map(line)].join("\n");
}

export function render(md, tools) {
  const s = md.indexOf(START);
  const e = md.indexOf(END);
  if (s < 0 || e < s) throw new Error(`${path.relative(ROOT, MD_FILE)} needs the two marker lines:\n${START}\n${END}`);
  return `${md.slice(0, s)}${START}\n\n${table(tools)}\n\n${md.slice(e)}`;
}

async function main() {
  const check = process.argv.includes("--check");
  const { TOOLS } = await import(pathToFileURL(TOOLS_FILE).href);
  const md = fs.readFileSync(MD_FILE, "utf8");
  const out = render(md, TOOLS);
  if (out === md) {
    if (!check) console.log("tools-table: tools.md is up to date");
    return;
  }
  if (check) {
    console.error("tools-table: the table in shared/media/tools/tools.md does not match scripts/tools.mjs. Run: pnpm run fix");
    process.exit(1);
  }
  fs.writeFileSync(MD_FILE, out);
  console.log("tools-table: wrote shared/media/tools/tools.md (now run pnpm run shared)");
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) await main();
