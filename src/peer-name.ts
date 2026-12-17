import * as fs from 'node:fs';
import * as path from 'node:path';
import { displayLabel } from './utils/sanitize.ts';

const MAX_FILES = 256;
const MAX_BYTES = 64 * 1024;

function readSession(file: string, sessionId: string, buffer: Buffer) {
  try {
    const fd = fs.openSync(file, fs.constants.O_RDONLY | (fs.constants.O_NOFOLLOW ?? 0));
    try {
      const stat = fs.fstatSync(fd);
      if (!stat.isFile() || stat.size > buffer.length) return null;
      let length = 0;
      while (length < stat.size) {
        const bytes = fs.readSync(fd, buffer, length, stat.size - length, length);
        if (!bytes) return null;
        length += bytes;
      }
      if (fs.fstatSync(fd).size !== length) return null;
      const record = JSON.parse(buffer.toString('utf8', 0, length));
      if (record?.sessionId !== sessionId) return null;
      return { mtimeMs: stat.mtimeMs, name: displayLabel(record.name, 80) || null };
    } finally {
      fs.closeSync(fd);
    }
  } catch {
    // Sessions can exit or rewrite their records during the scan.
    return null;
  }
}

export function readPeerName(sessionsDir: string, sessionId: unknown): string | null {
  if (typeof sessionId !== 'string' || !sessionId) return null;
  let newest: { mtimeMs: number; name: string | null } | null = null;
  try {
    const dir = fs.opendirSync(sessionsDir);
    try {
      const buffer = Buffer.alloc(MAX_BYTES);
      let scanned = 0;
      while (scanned < MAX_FILES) {
        const entry = dir.readSync();
        if (!entry) break;
        if (!entry.isFile() || !entry.name.endsWith('.json')) continue;
        scanned++;
        const match = readSession(path.join(sessionsDir, entry.name), sessionId, buffer);
        // A resumed session may have cleared the name left by a stale PID.
        if (match && (!newest || match.mtimeMs > newest.mtimeMs)) newest = match;
      }
    } finally {
      dir.closeSync();
    }
  } catch {
    return null;
  }
  return newest?.name ?? null;
}
