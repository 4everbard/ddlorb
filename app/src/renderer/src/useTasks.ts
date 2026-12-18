import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type Dispatch,
  type SetStateAction
} from 'react'

import type {
  Annotation,
  ArchivedTask,
  BoardData,
  Note,
  Task
} from '../../shared/tasks'
import { fetchBoard, saveBoard, subscribeBoard } from './store'

export type TasksHandle = {
  tasks: Task[]
  archived: ArchivedTask[]
  notes: Note[]
  annotations: Annotation[]
  ready: boolean
  error: string | null
  /** Retry the failed load (before ready) or save (after ready). */
  retry: () => void
  setTasks: Dispatch<SetStateAction<Task[]>>
  setArchived: Dispatch<SetStateAction<ArchivedTask[]>>
  setNotes: Dispatch<SetStateAction<Note[]>>
  setAnnotations: Dispatch<SetStateAction<Annotation[]>>
}

type UseTasksOptions = {
  /** The ball only reads; it must never save or it could echo panel writes. */
  readOnly?: boolean
}

const emptyBoard = (): BoardData => ({
  tasks: [],
  archived: [],
  notes: [],
  annotations: []
})

function reasonText(reason: unknown): string {
  if (reason instanceof Error && reason.message) return reason.message
  return String(reason)
}

const DEBOUNCE_MS = 180
const MAX_RETRY_MS = 10_000

/**
 * Loads the board once, follows `tasks:changed`, and persists user edits with a
 * short debounce. A save only counts as synced after the main process accepted
 * it; failures stay dirty, are retried with backoff, and are visible to the UI.
 */
export function useTasks(options: UseTasksOptions = {}): TasksHandle {
  const readOnly = options.readOnly ?? false
  const [board, setBoard] = useState<BoardData>(emptyBoard)
  const [ready, setReady] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [loadAttempt, setLoadAttempt] = useState(0)

  /** JSON last confirmed on disk (or loaded from disk). */
  const lastSynced = useRef('')
  const boardRef = useRef<BoardData>(board)
  const jsonRef = useRef(JSON.stringify(board))
  const readyRef = useRef(ready)
  const readOnlyRef = useRef(readOnly)
  boardRef.current = board
  jsonRef.current = JSON.stringify(board)
  readyRef.current = ready
  readOnlyRef.current = readOnly

  const savingPromise = useRef<Promise<void> | null>(null)
  const runSaveRef = useRef<() => Promise<void>>(async () => {})
  const debounceTimer = useRef<number | null>(null)
  const retryTimer = useRef<number | null>(null)
  const retryAttempt = useRef(0)

  const clearDebounce = (): void => {
    if (debounceTimer.current !== null) {
      window.clearTimeout(debounceTimer.current)
      debounceTimer.current = null
    }
  }

  const clearRetry = (): void => {
    if (retryTimer.current !== null) {
      window.clearTimeout(retryTimer.current)
      retryTimer.current = null
    }
  }

  const runSave = useCallback(async (): Promise<void> => {
    if (readOnlyRef.current || !readyRef.current) return
    if (savingPromise.current) {
      await savingPromise.current
      return
    }
    if (jsonRef.current === lastSynced.current) {
      clearRetry()
      setError(null)
      return
    }

    const run = async (): Promise<void> => {
      // Keep sending until the latest local state is persisted. When the
      // main process returns a changed canonical board (for example after
      // archiving a completed task), adopt it only if no newer local edit is
      // waiting.
      while (readyRef.current && jsonRef.current !== lastSynced.current) {
        const snapshotJson = jsonRef.current
        const snapshot = boardRef.current
        try {
          const saved = await saveBoard(snapshot)
          const savedJson = JSON.stringify(saved)
          lastSynced.current = savedJson
          retryAttempt.current = 0
          clearRetry()
          setError(null)
          if (jsonRef.current === snapshotJson) {
            boardRef.current = saved
            jsonRef.current = savedJson
            setBoard(saved)
          }
        } catch (reason) {
          console.error('[ddlorb] failed to save board', reason)
          setError(`保存失败：${reasonText(reason)}`)
          const attempt = Math.min(retryAttempt.current + 1, 5)
          retryAttempt.current = attempt
          if (retryTimer.current === null) {
            const delay = Math.min(
              MAX_RETRY_MS,
              500 * 2 ** (attempt - 1)
            )
            retryTimer.current = window.setTimeout(() => {
              retryTimer.current = null
              void runSaveRef.current()
            }, delay)
          }
          return
        }
      }
    }

    const promise = run()
    savingPromise.current = promise
    try {
      await promise
    } finally {
      // Only the run that owns the lock may release it. Clearing the lock
      // before assigning the promise here (as an inner finally would do for a
      // clean no-op run) permanently wedged every later save.
      if (savingPromise.current === promise) savingPromise.current = null
    }
  }, [])
  runSaveRef.current = runSave

  // Initial load / explicit retry after a failed load.
  useEffect(() => {
    let alive = true
    setError(null)
    void fetchBoard()
      .then((loaded) => {
        if (!alive) return
        const json = JSON.stringify(loaded)
        lastSynced.current = json
        boardRef.current = loaded
        jsonRef.current = json
        setBoard(loaded)
        setReady(true)
        setError(null)
      })
      .catch((reason) => {
        if (!alive) return
        console.error('[ddlorb] failed to load board', reason)
        setError(`读取数据失败：${reasonText(reason)}`)
        // Stay not-ready so edits can never be saved on top of an unknown board.
        setReady(false)
      })
    return () => {
      alive = false
    }
  }, [loadAttempt])

  // Follow the other window / main-process archival broadcasts. While local
  // edits are dirty, do not let an incoming whole-board snapshot overwrite
  // them; our own save returns the same canonical state when it finishes.
  useEffect(() => {
    return subscribeBoard((incoming) => {
      if (!readyRef.current) return
      const json = JSON.stringify(incoming)
      if (json === lastSynced.current) return
      // The read-only ball has no local edits to protect and must keep following
      // panel changes. Only the editor ignores broadcasts while it is dirty.
      if (!readOnlyRef.current && jsonRef.current !== lastSynced.current) return
      lastSynced.current = json
      boardRef.current = incoming
      jsonRef.current = json
      setBoard(incoming)
    })
  }, [])

  // Debounced save whenever the local board differs from the persisted one.
  useEffect(() => {
    if (!ready || readOnly) return
    const json = JSON.stringify(board)
    if (json === lastSynced.current) {
      // A failed save followed by undoing the edit is clean again; drop the
      // stale error banner instead of making Retry look broken.
      clearRetry()
      setError(null)
      return
    }

    clearRetry()
    clearDebounce()
    debounceTimer.current = window.setTimeout(() => {
      debounceTimer.current = null
      void runSaveRef.current()
    }, DEBOUNCE_MS)
    return clearDebounce
  }, [board, ready, readOnly])

  // Flush on main-process request before quit. Blurring the active field first
  // commits inline editors (task title, note textarea, etc.) so their onBlur
  // handlers become part of the board we are about to send.
  useEffect(() => {
    if (readOnly) return
    const api = window.ddlorb?.tasks
    if (!api?.onFlushRequest) return
    return api.onFlushRequest(async () => {
      const active = document.activeElement as HTMLElement | null
      if (
        active &&
        (active.tagName === 'INPUT' ||
          active.tagName === 'TEXTAREA' ||
          active.isContentEditable)
      ) {
        active.blur()
        await new Promise<void>((resolve) => window.setTimeout(resolve, 0))
      }
      clearDebounce()
      clearRetry()
      await runSaveRef.current()
    })
  }, [readOnly])

  const retry = useCallback((): void => {
    if (!readyRef.current) {
      setLoadAttempt((attempt) => attempt + 1)
      return
    }
    if (jsonRef.current === lastSynced.current) {
      clearRetry()
      setError(null)
      return
    }
    clearRetry()
    void runSaveRef.current()
  }, [])

  useEffect(
    () => () => {
      clearDebounce()
      clearRetry()
    },
    []
  )

  const setTasks: Dispatch<SetStateAction<Task[]>> = (action) => {
    // Editing is read-only until the first successful load. Otherwise an edit
    // made after a failed read could later be saved over the real file.
    if (!readyRef.current) return
    setBoard((current) => ({
      ...current,
      tasks:
        typeof action === 'function' ? action(current.tasks) : action
    }))
  }

  const setArchived: Dispatch<SetStateAction<ArchivedTask[]>> = (action) => {
    if (!readyRef.current) return
    setBoard((current) => ({
      ...current,
      archived:
        typeof action === 'function' ? action(current.archived) : action
    }))
  }

  const setNotes: Dispatch<SetStateAction<Note[]>> = (action) => {
    if (!readyRef.current) return
    setBoard((current) => ({
      ...current,
      notes: typeof action === 'function' ? action(current.notes) : action
    }))
  }

  const setAnnotations: Dispatch<SetStateAction<Annotation[]>> = (action) => {
    if (!readyRef.current) return
    setBoard((current) => ({
      ...current,
      annotations:
        typeof action === 'function' ? action(current.annotations) : action
    }))
  }

  return {
    tasks: board.tasks,
    archived: board.archived,
    notes: board.notes,
    annotations: board.annotations,
    ready,
    error,
    retry,
    setTasks,
    setArchived,
    setNotes,
    setAnnotations
  }
}
