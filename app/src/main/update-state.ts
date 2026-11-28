/**
 * Tiny persisted state for update notifications.
 *
 * We remember the version we already prompted for so the same release does not
 * open a modal on every launch. The tray item remains available regardless.
 */

import {
  existsSync,
  mkdirSync,
  readFileSync,
  renameSync,
  writeFileSync
} from 'node:fs'
import { join } from 'node:path'

export type UpdateState = {
  promptedVersion: string | null
  lastCheckAt: string | null
}

export type UpdateStateStore = {
  readonly file: string
  load: () => UpdateState
  save: (state: UpdateState) => void
}

const DEFAULTS: UpdateState = {
  promptedVersion: null,
  lastCheckAt: null
}

export function createUpdateStateStore(directory: string): UpdateStateStore {
  const file = join(directory, 'update-state.json')
  const tempFile = `${file}.tmp`

  const load = (): UpdateState => {
    if (!existsSync(file)) return { ...DEFAULTS }
    try {
      const parsed: unknown = JSON.parse(
        readFileSync(file, 'utf8').replace(/^\uFEFF/, '')
      )
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
        return { ...DEFAULTS }
      }
      const record = parsed as Record<string, unknown>
      return {
        promptedVersion:
          typeof record.promptedVersion === 'string' &&
          record.promptedVersion.trim()
            ? record.promptedVersion.trim()
            : null,
        lastCheckAt:
          typeof record.lastCheckAt === 'string' && record.lastCheckAt.trim()
            ? record.lastCheckAt.trim()
            : null
      }
    } catch {
      return { ...DEFAULTS }
    }
  }

  const save = (state: UpdateState): void => {
    mkdirSync(directory, { recursive: true })
    writeFileSync(tempFile, `${JSON.stringify(state, null, 2)}\n`, 'utf8')
    renameSync(tempFile, file)
  }

  return { file, load, save }
}
