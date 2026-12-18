/**
 * Main-process settings persistence.
 *
 * `userData/settings.json`, with the atomic-write / backup / quarantine rules
 * from json-file.ts. A corrupt file never blocks startup: it is set aside and
 * the defaults take over.
 */

import { join } from 'node:path'

import {
  DEFAULT_SETTINGS,
  normalizeSettings,
  type Settings
} from '../shared/settings'
import { createJsonFile } from './json-file'

export type SettingsStore = {
  readonly file: string
  load: () => Settings
  save: (patch: unknown) => Settings
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value && typeof value === 'object' && !Array.isArray(value))
}

export function createSettingsStore(directory: string): SettingsStore {
  const json = createJsonFile(join(directory, 'settings.json'))
  let cached: Settings | null = null

  const load = (): Settings => {
    if (cached) return cached
    const result = json.read()
    if (result.status === 'ok' && isRecord(result.value)) {
      cached = normalizeSettings(result.value)
      return cached
    }
    const mainDamaged = result.status === 'invalid' || result.status === 'ok'

    // A damaged or accidentally deleted main file must not throw away the
    // previous settings when the backup still holds a usable copy.
    const backup = json.readBackup()
    if (backup.status === 'ok' && isRecord(backup.value)) {
      const recovered = normalizeSettings(backup.value)
      if (mainDamaged) json.quarantine()
      try {
        json.write(recovered, { backup: false })
      } catch {
        // Keep the recovered settings in memory; a later save retries the write.
      }
      cached = recovered
      return cached
    }

    if (mainDamaged) json.quarantine()
    cached = { ...DEFAULT_SETTINGS }
    return cached
  }

  const save = (patch: unknown): Settings => {
    const current = load()
    const merged = normalizeSettings({
      ...current,
      ...(isRecord(patch) ? patch : {})
    })
    json.write(merged)
    cached = merged
    return merged
  }

  return { file: json.path, load, save }
}
