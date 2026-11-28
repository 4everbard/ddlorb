/**
 * Main-process task persistence.
 *
 * - `userData/data/tasks.json`
 * - stores `{ tasks, archived, notes, annotations }`
 * - no data migration: old `subtasks` / `memos` fields are dropped on read
 * - write to `tasks.json.tmp`, then rename over the target
 * - keep the previous good file as `tasks.json.bak`
 * - quarantine unreadable JSON as `tasks.json.corrupt-<timestamp>` and reseed
 *
 * No native dependencies: plain JSON + node:fs.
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
  createSeedBoard,
  isDone,
  normalizeBoard,
  rollDailyTask,
  rollWeeklyTask,
  shouldArchive,
  type ArchivedTask,
  type BoardData
} from '../shared/tasks'

export type ArchiveResult = {
  board: BoardData
  changed: boolean
}

export type TaskStore = {
  readonly file: string
  load: () => BoardData
  save: (input: unknown) => BoardData
  archiveDue: (at?: Date) => ArchiveResult
}

export type TaskStoreOptions = {
  /** Injectable clock, mainly for tests. */
  now?: () => Date
}

const timestamp = (): string => new Date().toISOString().replace(/[:.]/g, '-')

export function createTaskStore(
  directory: string,
  options: TaskStoreOptions = {}
): TaskStore {
  const file = join(directory, 'tasks.json')
  const tempFile = `${file}.tmp`
  const backupFile = `${file}.bak`
  const now = options.now ?? (() => new Date())

  const ensureDirectory = (): void => {
    mkdirSync(directory, { recursive: true })
  }

  const writeAtomic = (data: BoardData): void => {
    ensureDirectory()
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

  const quarantine = (): string | null => {
    if (!existsSync(file)) return null
    const target = `${file}.corrupt-${timestamp()}`
    try {
      renameSync(file, target)
      return target
    } catch {
      return null
    }
  }

  const seed = (): BoardData => {
    const data = createSeedBoard(now())
    writeAtomic(data)
    return data
  }

  const load = (): BoardData => {
    ensureDirectory()
    if (!existsSync(file)) return seed()

    try {
      const raw = readFileSync(file, 'utf8').replace(/^\uFEFF/, '')
      return normalizeBoard(JSON.parse(raw))
    } catch {
      quarantine()
      try {
        return seed()
      } catch {
        // If even the seed cannot be written, keep the app usable in memory.
        return createSeedBoard(now())
      }
    }
  }

  const save = (input: unknown): BoardData => {
    const data = normalizeBoard(input)
    writeAtomic(data)
    return data
  }

  /**
   * Runs once at startup and every minute from the main process. It also
   * stamps legacy KO tasks that predate `completedAt`, rolls daily tasks into
   * the new day, and archives non-daily KO tasks after their completion day.
   */
  const archiveDue = (at = now()): ArchiveResult => {
    const board = load()
    let changed = false
    const stamped = board.tasks.map((task) => {
      if (isDone(task) && !task.completedAt) {
        changed = true
        return { ...task, completedAt: at.toISOString() }
      }
      if (!isDone(task) && task.completedAt) {
        changed = true
        return { ...task, completedAt: null }
      }
      return task
    })

    // Daily / weekly tasks reset their completion and move their deadline
    // instead of entering the archive.
    const tasks = stamped.map((task) => {
      const rolled = rollWeeklyTask(rollDailyTask(task, at), at)
      if (rolled !== task) changed = true
      return rolled
    })

    const due = tasks.filter((task) => shouldArchive(task, at))
    if (due.length === 0) {
      if (!changed) return { board, changed: false }
      const next = { ...board, tasks }
      writeAtomic(next)
      return { board: next, changed: true }
    }

    const dueIds = new Set(due.map((task) => task.id))
    const archived: ArchivedTask[] = due.map((task) => ({
      ...task,
      completedAt: task.completedAt ?? at.toISOString(),
      archivedAt: at.toISOString()
    }))
    const next: BoardData = {
      ...board,
      tasks: tasks.filter((task) => !dueIds.has(task.id)),
      archived: [...archived, ...board.archived]
    }
    writeAtomic(next)
    return { board: next, changed: true }
  }

  return { file, load, save, archiveDue }
}
