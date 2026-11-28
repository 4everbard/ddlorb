import {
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

/**
 * Loads the board once, follows `tasks:changed`, and persists user edits with a
 * short debounce (so dragging a progress bar does not write on every pixel).
 */
export function useTasks(options: UseTasksOptions = {}): TasksHandle {
  const readOnly = options.readOnly ?? false
  const [board, setBoard] = useState<BoardData>(emptyBoard)
  const [ready, setReady] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const lastSynced = useRef('')

  useEffect(() => {
    let alive = true

    void fetchBoard()
      .then((loaded) => {
        if (!alive) return
        lastSynced.current = JSON.stringify(loaded)
        setBoard(loaded)
        setReady(true)
      })
      .catch((reason) => {
        if (!alive) return
        console.error('[mikuboard] failed to load board', reason)
        setError(String(reason))
        setReady(true)
      })

    const unsubscribe = subscribeBoard((incoming) => {
      if (!alive) return
      const json = JSON.stringify(incoming)
      // This is the echo guard: a broadcast of state we already applied must
      // not schedule another save.
      if (json === lastSynced.current) return
      lastSynced.current = json
      setBoard(incoming)
    })

    return () => {
      alive = false
      unsubscribe()
    }
  }, [])

  useEffect(() => {
    if (!ready || readOnly) return
    const json = JSON.stringify(board)
    if (json === lastSynced.current) return

    const timer = window.setTimeout(() => {
      lastSynced.current = json
      void saveBoard(board)
        .then((saved) => {
          const savedJson = JSON.stringify(saved)
          if (savedJson !== json) {
            lastSynced.current = savedJson
            setBoard(saved)
          }
        })
        .catch((reason) => {
          console.error('[mikuboard] failed to save board', reason)
          setError(String(reason))
        })
    }, 180)

    return () => window.clearTimeout(timer)
  }, [board, ready, readOnly])

  const setTasks: Dispatch<SetStateAction<Task[]>> = (action) => {
    setBoard((current) => ({
      ...current,
      tasks:
        typeof action === 'function' ? action(current.tasks) : action
    }))
  }

  const setArchived: Dispatch<SetStateAction<ArchivedTask[]>> = (action) => {
    setBoard((current) => ({
      ...current,
      archived:
        typeof action === 'function' ? action(current.archived) : action
    }))
  }

  const setNotes: Dispatch<SetStateAction<Note[]>> = (action) => {
    setBoard((current) => ({
      ...current,
      notes: typeof action === 'function' ? action(current.notes) : action
    }))
  }

  const setAnnotations: Dispatch<SetStateAction<Annotation[]>> = (action) => {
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
    setTasks,
    setArchived,
    setNotes,
    setAnnotations
  }
}
