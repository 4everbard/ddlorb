/**
 * Main-process settings persistence, modelled on data-store.ts.
 *
 * - `userData/settings.json`
 * - write to `settings.json.tmp`, then rename over the target
 * - keep the previous good file as `settings.json.bak`
 * - a corrupt file is quarantined as `settings.json.corrupt-<timestamp>` and
 *   the defaults take over, so a bad file can never block startup
 */

import {
  copyFileSync,
  existsSync,
  mkdirSync,
  readFileSync,
  renameSync,
  writeFileSync
} from 'node:fs'
import { join } from 'node:path'

import {
  DEFAULT_SETTINGS,
  normalizeSettings,
  type Settings
} from '../shared/settings'

export type SettingsStore = {
  readonly file: string
  load: () => Settings
  save: (patch: unknown) => Settings
}

const timestamp = (): string => new Date().toISOString().replace(/[:.]/g, '-')

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value && typeof value === 'object' && !Array.isArray(value))
}

export function createSettingsStore(directory: string): SettingsStore {
  const file = join(directory, 'settings.json')
  const tempFile = `${file}.tmp`
  const backupFile = `${file}.bak`
  let cached: Settings | null = null

  const writeAtomic = (data: Settings): void => {
    mkdirSync(directory, { recursive: true })
    writeFileSync(tempFile, `${JSON.stringify(data, null, 2)}\n`, 'utf8')
    if (existsSync(file)) {
      try {
        copyFileSync(file, backupFile)
      } catch {
        // A failed backup must not block the save.
      }
    }
    renameSync(tempFile, file)
  }

  const quarantine = (): void => {
    if (!existsSync(file)) return
    try {
      renameSync(file, `${file}.corrupt-${timestamp()}`)
    } catch {
      // If the rename fails, fall back to the in-memory defaults.
    }
  }

  const load = (): Settings => {
    if (cached) return cached
    if (!existsSync(file)) {
      cached = { ...DEFAULT_SETTINGS }
      return cached
    }
    try {
      const raw = readFileSync(file, 'utf8').replace(/^\uFEFF/, '')
      cached = normalizeSettings(JSON.parse(raw))
    } catch {
      quarantine()
      cached = { ...DEFAULT_SETTINGS }
    }
    return cached
  }

  const save = (patch: unknown): Settings => {
    const current = load()
    const merged = normalizeSettings({
      ...current,
      ...(isRecord(patch) ? patch : {})
    })
    writeAtomic(merged)
    cached = merged
    return merged
  }

  return { file, load, save }
}
