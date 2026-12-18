import {
  normalizeBoard,
  type BoardData
} from '../../shared/tasks'

export * from '../../shared/tasks'

type TasksBridge = NonNullable<NonNullable<Window['ddlorb']>['tasks']>

const bridge = (): TasksBridge | undefined => window.ddlorb?.tasks

/**
 * The renderer never owns data: the main process holds the JSON file and the
 * preload bridge is the only way to read or write it. A missing bridge or a
 * rejected read is an error, never an empty board: pretending the library is
 * empty invites the user's next edit to overwrite real data.
 */
export async function fetchBoard(): Promise<BoardData> {
  const api = bridge()
  if (!api) throw new Error('DDLORB preload bridge is unavailable')
  return normalizeBoard(await api.get())
}

export async function saveBoard(data: BoardData): Promise<BoardData> {
  const normalized = normalizeBoard(data)
  const api = bridge()
  if (!api) throw new Error('DDLORB preload bridge is unavailable')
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
