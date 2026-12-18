/**
 * A small JSON file helper shared by the task and settings stores.
 *
 * Both files need the same three guarantees, so they live here once:
 * - write to `<file>.tmp`, flush it to disk, then rename over the target, so a
 *   crash mid-write cannot leave a half-written file
 * - keep the previous good file as `<file>.bak`; only a file that still parses
 *   as JSON is allowed to replace that backup, and the backup is replaced
 *   atomically too
 * - expose the backup for read so the stores can recover instead of starting
 *   empty when the main file is damaged
 * - quarantine an unreadable file as `<file>.corrupt-<timestamp>` instead of
 *   silently overwriting it
 */

import {
  closeSync,
  copyFileSync,
  existsSync,
  fsyncSync,
  mkdirSync,
  openSync,
  readFileSync,
  renameSync,
  unlinkSync,
  writeFileSync
} from 'node:fs'
import { dirname } from 'node:path'

export type JsonReadResult =
  | { status: 'missing' }
  | { status: 'invalid' }
  | { status: 'ok'; value: unknown }

export type JsonFile = {
  readonly path: string
  ensureDirectory: () => void
  read: () => JsonReadResult
  readBackup: () => JsonReadResult
  /** `backup: false` leaves the existing `.bak` untouched (used while restoring). */
  write: (value: unknown, options?: { backup?: boolean }) => void
  /** Returns the new path, or null when the rename was not possible. */
  quarantine: () => string | null
}

const timestamp = (): string => new Date().toISOString().replace(/[:.]/g, '-')

function readJson(path: string): JsonReadResult {
  if (!existsSync(path)) return { status: 'missing' }
  try {
    // Windows editors like to prepend a BOM; JSON.parse rejects it.
    const raw = readFileSync(path, 'utf8').replace(/^\uFEFF/, '')
    return { status: 'ok', value: JSON.parse(raw) }
  } catch {
    return { status: 'invalid' }
  }
}

/** Flush file contents before the file is renamed over another path. */
function syncFile(path: string): void {
  // Windows rejects FlushFileBuffers through a read-only handle (EPERM), so
  // use read/write access. Nothing is written through this descriptor.
  const fd = openSync(path, 'r+')
  try {
    fsyncSync(fd)
  } finally {
    closeSync(fd)
  }
}

function removeQuietly(path: string): void {
  try {
    if (existsSync(path)) unlinkSync(path)
  } catch {
    // A leftover temp file is harmless; the next write overwrites it.
  }
}

export function createJsonFile(path: string): JsonFile {
  const tempFile = `${path}.tmp`
  const backupFile = `${path}.bak`
  const backupTempFile = `${backupFile}.tmp`

  const ensureDirectory = (): void => {
    mkdirSync(dirname(path), { recursive: true })
  }

  const read = (): JsonReadResult => readJson(path)
  const readBackup = (): JsonReadResult => readJson(backupFile)

  const write = (
    value: unknown,
    options: { backup?: boolean } = {}
  ): void => {
    ensureDirectory()
    try {
      writeFileSync(tempFile, `${JSON.stringify(value, null, 2)}\n`, 'utf8')
      syncFile(tempFile)
      if (options.backup !== false && existsSync(path)) {
        try {
          // Never let a corrupt (or half-edited) main file replace the last
          // usable backup. Schema validation is the caller's job; parseable
          // JSON is the minimum bar for rotating a backup.
          if (readJson(path).status === 'ok') {
            copyFileSync(path, backupTempFile)
            syncFile(backupTempFile)
            renameSync(backupTempFile, backupFile)
          }
        } catch {
          removeQuietly(backupTempFile)
          // A failed backup must not block the save.
        }
      }
      renameSync(tempFile, path)
    } catch (error) {
      removeQuietly(tempFile)
      removeQuietly(backupTempFile)
      throw error
    }
  }

  const quarantine = (): string | null => {
    if (!existsSync(path)) return null
    const target = `${path}.corrupt-${timestamp()}`
    try {
      renameSync(path, target)
      return target
    } catch {
      return null
    }
  }

  return { path, ensureDirectory, read, readBackup, write, quarantine }
}
