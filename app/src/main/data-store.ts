/**
 * Main-process task persistence.
 *
 * - `userData/data/tasks.json`
 * - stores `{ tasks, archived, notes, annotations }`
 * - no data migration: old `subtasks` / `memos` fields are dropped on read
 * - write to `tasks.json.tmp`, then rename over the target
 * - keep the previous good file as `tasks.json.bak`
 * - a damaged section only resets that section; the other arrays are kept
 * - only unparseable JSON is quarantined as `tasks.json.corrupt-<timestamp>`,
 *   and the panel is told the new path (no silent reseed)
 * - a brand-new profile starts empty; no demo tasks are written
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
  createEmptyBoard,
  isDone,
  normalizeBoard,
  normalizeBoardSections,
  rollDailyTask,
  rollWeeklyTask,
  shouldArchive,
  type ArchivedTask,
  type BoardData,
  type BoardSection,
  type DataNotice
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
  /** Last storage problem seen while loading, if any. */
  notice: () => DataNotice | null
}

export type TaskStoreOptions = {
  /** Injectable clock, mainly for tests. */
  now?: () => Date
}

const timestamp = (): string => new Date().toISOString().replace(/[:.]/g, '-')

const SECTION_LABELS: Record<BoardSection, string> = {
  tasks: '任务',
  archived: '归档',
  notes: '笔记',
  annotations: '标注'
}

export function createTaskStore(
  directory: string,
  options: TaskStoreOptions = {}
): TaskStore {
  const file = join(directory, 'tasks.json')
  const tempFile = `${file}.tmp`
  const backupFile = `${file}.bak`
  const now = options.now ?? (() => new Date())
  let lastNotice: DataNotice | null = null
  let hasLoaded = false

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

  /** First launch / unreadable file: start empty, never with demo tasks. */
  const writeEmptyBoard = (): BoardData => {
    const data = createEmptyBoard()
    try {
      writeAtomic(data)
    } catch {
      // If even the empty board cannot be written, keep the app usable in
      // memory. The next save retries the write.
    }
    return data
  }

  const quarantineAndReset = (): BoardData => {
    const quarantined = quarantine()
    lastNotice = {
      kind: 'quarantined',
      path: quarantined,
      message: quarantined
        ? `数据文件无法解析，已隔离到：${quarantined}。本次以空数据启动。`
        : `数据文件无法解析，且无法改名隔离（文件可能被占用）：${file}。本次以空数据启动。`
    }
    return writeEmptyBoard()
  }

  const load = (): BoardData => {
    ensureDirectory()
    hasLoaded = true
    if (!existsSync(file)) return writeEmptyBoard()

    let parsed: unknown
    try {
      const raw = readFileSync(file, 'utf8').replace(/^\uFEFF/, '')
      parsed = JSON.parse(raw)
    } catch {
      return quarantineAndReset()
    }

    try {
      const { board, invalidSections } = normalizeBoardSections(parsed)
      if (invalidSections.length > 0) {
        const labels = invalidSections.map(
          (section) => `${SECTION_LABELS[section]}（${section}）`
        )
        lastNotice = {
          kind: 'sections',
          sections: invalidSections,
          message: `数据文件的部分内容损坏，已跳过：${labels.join(
            '、'
          )}；其余数据已保留。文件：${file}`
        }
      } else if (lastNotice?.kind === 'sections') {
        // The file reads cleanly again (the renderer rewrote it after the
        // user's next edit), so the old warning no longer applies.
        lastNotice = null
      }
      return board
    } catch {
      // Root is neither an object nor a task array: nothing can be recovered.
      return quarantineAndReset()
    }
  }

  const save = (input: unknown): BoardData => {
    // Saving stays strict: a malformed IPC payload must not overwrite the
    // on-disk file with a half-empty board.
    const data = normalizeBoard(input)
    writeAtomic(data)
    hasLoaded = true
    lastNotice = null
    return data
  }

  const notice = (): DataNotice | null => {
    if (!hasLoaded) load()
    return lastNotice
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

  return { file, load, save, archiveDue, notice }
}
