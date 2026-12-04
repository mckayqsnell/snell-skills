// Synced from shared/media/scripts/cloud.mjs by pnpm run shared: edit it there.
// Folders a sync app owns, where files can be cloud-only placeholders or held while syncing.
//   import { cloudFolder, cloudOnly } from './cloud.mjs';
//   cloudFolder(path)  ->  'OneDrive', 'iCloud', 'Dropbox', 'Google Drive', 'a cloud folder' or null
//   cloudOnly(file)    ->  Windows: true when the file is only a placeholder (reading it downloads it); else null
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

// OneDrive (and the folders Windows backs up to it), iCloud, Dropbox, Google Drive.
export function cloudFolder(p, env = process.env) {
  const full = path.resolve(p);
  const inside = (dir) => { const r = path.relative(dir, full); return r && !r.startsWith('..') && !path.isAbsolute(r); };
  if ([env.OneDrive, env.OneDriveConsumer, env.OneDriveCommercial].filter(Boolean).some(inside)) return 'OneDrive';
  const parts = full.split(/[\\/]/);
  if (parts.some((x) => /^OneDrive( - .+)?$/i.test(x) || /^OneDrive-/i.test(x))) return 'OneDrive';
  if (/[\\/]Library[\\/]Mobile Documents[\\/]/.test(full) || parts.includes('iCloudDrive')) return 'iCloud';
  if (parts.some((x) => /^Dropbox( \(.+\))?$/i.test(x))) return 'Dropbox';
  if (parts.some((x) => /^(Google Drive|GoogleDrive-.+|My Drive)$/i.test(x))) return 'Google Drive';
  if (/[\\/]Library[\\/]CloudStorage[\\/]/.test(full)) return 'a cloud folder';
  return null;
}

// Windows: whether a file is only a placeholder in the cloud (offline, recall on open, recall on data access).
export function cloudOnly(file) {
  if (process.platform !== 'win32' || !fs.existsSync(file)) return null;
  try {
    const out = execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', '[int](Get-Item -LiteralPath $env:EV_FILE -Force).Attributes'],
      { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], env: { ...process.env, EV_FILE: file }, timeout: 20000, windowsHide: true });
    const attr = Number(out.trim());
    return Boolean(attr & 0x1000 || attr & 0x40000 || attr & 0x400000);
  } catch { return null; }
}
