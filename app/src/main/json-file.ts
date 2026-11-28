/**
 * A small JSON file helper shared by the task and settings stores.
 *
 * Both files need the same three guarantees, so they live here once:
 * - write to `<file>.tmp` and rename over the target, so a crash mid-write
 *   cannot leave a half-written file (rename is atomic on the same volume)
 * - keep the previous good file as `<file>.bak`
 * - quarantine an unreadable file as `<file>.corrupt-<timestamp>` instead of
 *   silently overwriting it
 */

import {
  copyFileSync,
  existsSync,
  mkdirSync,
  readFileSync,
  renameSync,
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
  write: (value: unknown) => void
  /** Returns the new path, or null when the rename was not possible. */
  quarantine: () => string | null
}

const timestamp = (): string => new Date().toISOString().replace(/[:.]/g, '-')

export function createJsonFile(path: string): JsonFile {
  const tempFile = `${path}.tmp`
  const backupFile = `${path}.bak`

  const ensureDirectory = (): void => {
    mkdirSync(dirname(path), { recursive: true })
  }

  const read = (): JsonReadResult => {
    if (!existsSync(path)) return { status: 'missing' }
    try {
      // Windows editors like to prepend a BOM; JSON.parse rejects it.
      const raw = readFileSync(path, 'utf8').replace(/^\uFEFF/, '')
      return { status: 'ok', value: JSON.parse(raw) }
    } catch {
      return { status: 'invalid' }
    }
  }

  const write = (value: unknown): void => {
    ensureDirectory()
    writeFileSync(tempFile, `${JSON.stringify(value, null, 2)}\n`, 'utf8')
    if (existsSync(path)) {
      try {
        copyFileSync(path, backupFile)
      } catch {
        // A failed backup must not block the save.
      }
    }
    renameSync(tempFile, path)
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

  return { path, ensureDirectory, read, write, quarantine }
}
