import {
  createEmptyBoard,
  normalizeBoard,
  type BoardData
} from '../../shared/tasks'

export * from '../../shared/tasks'

type TasksBridge = NonNullable<NonNullable<Window['mikuboard']>['tasks']>

const bridge = (): TasksBridge | undefined => window.mikuboard?.tasks

/**
 * The renderer never owns data: the main process holds the JSON file and the
 * preload bridge is the only way to read or write it. If the bridge is missing
 * the window is broken (or opened outside Electron), so show an empty board
 * instead of inventing a second storage location.
 */
export async function fetchBoard(): Promise<BoardData> {
  const api = bridge()
  if (!api) return createEmptyBoard()

  try {
    return normalizeBoard(await api.get())
  } catch (error) {
    console.error('[ddlorb] tasks:get failed', error)
    // Do not write the fallback back to the main store: show something
    // usable while leaving the on-disk file untouched.
    return createEmptyBoard()
  }
}

export async function saveBoard(data: BoardData): Promise<BoardData> {
  const normalized = normalizeBoard(data)
  const api = bridge()
  if (!api) return normalized
  return normalizeBoard(await api.save(normalized))
}

export function subscribeBoard(
  listener: (data: BoardData) => void
): () => void {
  const api = bridge()
  if (!api) return () => {}

  return api.onChanged((data) => {
    try {
      listener(normalizeBoard(data))
    } catch (error) {
      console.error('[ddlorb] invalid tasks:changed payload', error)
    }
  })
}
