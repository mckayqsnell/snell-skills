// Synced from shared/media/scripts/read-json.mjs by pnpm run shared: edit it there.
// Reads and writes JSON files the same way on every machine. Every script reads JSON through this file.
//   import { readJson, writeJson, writeAtomic, renameRetry } from './read-json.mjs';
//   readJson(file)            the data; throws an Error that names the file
//   readJson(file, fallback)  the fallback when the file is missing or not valid JSON
//   writeJson(file, data)     UTF-8 with no BOM, written to a temp file and renamed (never half a file)
// Why: Windows PowerShell 5.1 writes UTF-8 with a BOM (Out-File -Encoding utf8, Set-Content -Encoding utf8) and
// UTF-16 (Out-File, "> file"). JSON.parse refuses both. This reads them all.
import fs from 'node:fs';
import path from 'node:path';

// Text from a file's bytes: UTF-8 (with or without a BOM), or UTF-16 LE or BE with a BOM.
export function decodeText(buf) {
  const b = Buffer.from(buf);
  if (b[0] === 0xef && b[1] === 0xbb && b[2] === 0xbf) return b.subarray(3).toString('utf8');
  if (b[0] === 0xff && b[1] === 0xfe) return b.subarray(2).toString('utf16le');
  if (b[0] === 0xfe && b[1] === 0xff) {
    const le = Buffer.from(b.subarray(2, b.length - (b.length % 2)));
    return le.swap16().toString('utf16le');
  }
  return b.toString('utf8');
}
export const parseJson = (text) => JSON.parse(String(text).replace(/^﻿/, ''));

export function readJson(file, fallback) {
  let buf;
  try { buf = fs.readFileSync(file); } catch (e) {
    // only a missing file gets the fallback: a file we may not read (a lock, say) must not look free
    if (fallback !== undefined && (e.code === 'ENOENT' || e.code === 'ENOTDIR')) return fallback;
    throw new Error(`cannot read ${file}: ${e.code === 'ENOENT' ? 'no such file' : e.message}`);
  }
  try { return parseJson(decodeText(buf)); } catch (e) {
    if (fallback !== undefined) return fallback;
    throw new Error(`${file} is not valid JSON: ${e.message}`);
  }
}

// Windows: a virus scanner or sync app may hold a new file a moment, so a rename tries again a few times.
export function renameRetry(from, to) {
  for (let i = 0; ; i++) {
    try { fs.renameSync(from, to); return; } catch (e) {
      if (i > 5 || process.platform !== 'win32') throw e;
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 250);
    }
  }
}
// Written to a temp file and renamed, so a crash or a closed laptop never leaves half a file. UTF-8, no BOM.
export function writeAtomic(file, text) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.part`;
  fs.writeFileSync(tmp, text);
  renameRetry(tmp, file);
}
export const writeJson = (file, data, space = 1) => writeAtomic(file, JSON.stringify(data, null, space) + '\n');
