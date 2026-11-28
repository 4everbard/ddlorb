import {
  BOARD_STORAGE_KEY,
  STORAGE_KEY,
  createSeedBoard,
  normalizeBoard,
  type BoardData
} from '../../shared/tasks'

export * from '../../shared/tasks'

type TasksBridge = NonNullable<NonNullable<Window['mikuboard']>['tasks']>

const bridge = (): TasksBridge | undefined => window.mikuboard?.tasks

/**
 * Browser-only fallback, used by the Chrome/CDP checks in this DSH session.
 * Electron always goes through the preload bridge and the main-process JSON
 * store; localStorage is never the source of truth there.
 */
function loadLocalBoard(): BoardData {
  try {
    const boardRaw = localStorage.getItem(BOARD_STORAGE_KEY)
    if (boardRaw) return normalizeBoard(JSON.parse(boardRaw))

    // L1 stored a bare task array; migrate it on first read.
    const legacyRaw = localStorage.getItem(STORAGE_KEY)
    if (legacyRaw) {
      const migrated = normalizeBoard(JSON.parse(legacyRaw))
      localStorage.setItem(BOARD_STORAGE_KEY, JSON.stringify(migrated))
      return migrated
    }

    const seed = createSeedBoard()
    localStorage.setItem(BOARD_STORAGE_KEY, JSON.stringify(seed))
    return seed
  } catch {
    const seed = createSeedBoard()
    try {
      localStorage.setItem(BOARD_STORAGE_KEY, JSON.stringify(seed))
    } catch {
      // Private mode / quota: keep the panel usable in memory.
    }
    return seed
  }
}

export async function fetchBoard(): Promise<BoardData> {
  const api = bridge()
  if (api) {
    try {
      return normalizeBoard(await api.get())
    } catch (error) {
      console.error('[mikuboard] tasks:get failed', error)
      // Do not write the fallback back to the main store: show something
      // usable while leaving the on-disk file untouched.
      return createSeedBoard()
    }
  }
  return loadLocalBoard()
}

export async function saveBoard(data: BoardData): Promise<BoardData> {
  const normalized = normalizeBoard(data)
  const api = bridge()
  if (api) return normalizeBoard(await api.save(normalized))
  localStorage.setItem(BOARD_STORAGE_KEY, JSON.stringify(normalized))
  return normalized
}

export function subscribeBoard(
  listener: (data: BoardData) => void
): () => void {
  const api = bridge()
  if (api) {
    return api.onChanged((data) => {
      try {
        listener(normalizeBoard(data))
      } catch (error) {
        console.error('[mikuboard] invalid tasks:changed payload', error)
      }
    })
  }

  const onStorage = (event: StorageEvent): void => {
    if (
      (event.key !== BOARD_STORAGE_KEY && event.key !== STORAGE_KEY) ||
      !event.newValue
    ) {
      return
    }
    try {
      listener(normalizeBoard(JSON.parse(event.newValue)))
    } catch {
      // Ignore malformed cross-tab payloads in the browser fallback.
    }
  }
  window.addEventListener('storage', onStorage)
  return () => window.removeEventListener('storage', onStorage)
}
