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

import { join } from 'node:path'

import { createJsonFile } from './json-file'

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
  /** Normalise, apply due archive/rolls, then write once. */
  saveAndArchive: (input: unknown, at?: Date) => BoardData
  archiveDue: (at?: Date) => ArchiveResult
  /** Last storage problem seen while loading, if any. */
  notice: () => DataNotice | null
}

export type TaskStoreOptions = {
  /** Injectable clock, mainly for tests. */
  now?: () => Date
}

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
  const json = createJsonFile(join(directory, 'tasks.json'))
  const file = json.path
  const backupFile = `${file}.bak`
  const now = options.now ?? (() => new Date())
  let lastNotice: DataNotice | null = null
  let hasLoaded = false
  // A partially damaged main file must not replace the last fully usable .bak
  // on the first save after it was detected.
  let skipNextBackupRotation = false

  const writeAtomic = (
    data: BoardData,
    options: { backup?: boolean } = {}
  ): void => {
    json.write(data, options)
  }

  const quarantine = (): string | null => json.quarantine()

  /** First launch / unreadable file: start empty, never with demo tasks. */
  const writeEmptyBoard = (): BoardData => {
    const data = createEmptyBoard()
    try {
      // Do not let a freshly-created empty board rotate a possibly usable
      // backup over itself while recovering from damage.
      writeAtomic(data, { backup: false })
    } catch {
      // If even the empty board cannot be written, keep the app usable in
      // memory. The next save retries the write.
    }
    return data
  }

  /** Restore a usable backup after the main file is invalid or missing. */
  const recoverFromBackup = (
    missingMain: boolean
  ): BoardData | null => {
    const backup = json.readBackup()
    if (backup.status !== 'ok') return null
    let board: BoardData
    try {
      board = normalizeBoardSections(backup.value).board
    } catch {
      return null
    }

    const quarantined = quarantine()
    let restoreFailure: string | null = null
    try {
      // Keep the backup file itself intact while the recovered board is written
      // back to the main path.
      json.write(board, { backup: false })
    } catch (error) {
      restoreFailure = String(error)
    }
    const reason = missingMain
      ? '数据文件缺失'
      : quarantined
        ? `数据文件无法解析，原文件已隔离到：${quarantined}`
        : '数据文件无法解析，且原文件无法改名隔离'
            lastNotice = {
      kind: 'recovered',
      path: quarantined,
      backupPath: backupFile,
      message: restoreFailure
        ? `${reason}。已从备份 ${backupFile} 读取数据，但写回主文件失败：${restoreFailure}`
        : `${reason}。已从备份 ${backupFile} 恢复数据。`
    }
    return board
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
    json.ensureDirectory()
    hasLoaded = true

    const result = json.read()
    if (result.status === 'missing') {
      return recoverFromBackup(true) ?? writeEmptyBoard()
    }
    if (result.status === 'invalid') {
      return recoverFromBackup(false) ?? quarantineAndReset()
    }
    const parsed = result.value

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
            skipNextBackupRotation = true
      } else {
        skipNextBackupRotation = false
        if (lastNotice?.kind === 'sections') {
          // The file reads cleanly again (the renderer rewrote it after the
          // user's next edit), so the old warning no longer applies.
          lastNotice = null
        }
      }
      return board
    } catch {
      // Root is neither an object, a task array, nor an envelope with a tasks
      // key: try the backup before starting from an empty board.
      return recoverFromBackup(false) ?? quarantineAndReset()
    }
  }

  const save = (input: unknown): BoardData => {
    // Saving stays strict: a malformed IPC payload must not overwrite the
    // on-disk file with a half-empty board.
    const data = normalizeBoard(input)
    writeAtomic(data, { backup: !skipNextBackupRotation })
    skipNextBackupRotation = false
    hasLoaded = true
    lastNotice = null
    return data
  }

  const notice = (): DataNotice | null => {
    if (!hasLoaded) load()
    return lastNotice
  }

  /** Pure in-memory archival/roll pass used by both save paths. */
  const applyArchive = (board: BoardData, at: Date): ArchiveResult => {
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
      return { board: { ...board, tasks }, changed: true }
    }

    const dueIds = new Set(due.map((task) => task.id))
    const archived: ArchivedTask[] = due.map((task) => ({
      ...task,
      completedAt: task.completedAt ?? at.toISOString(),
      archivedAt: at.toISOString()
    }))
    return {
      board: {
        ...board,
        tasks: tasks.filter((task) => !dueIds.has(task.id)),
        archived: [...archived, ...board.archived]
      },
      changed: true
    }
  }

  /**
   * The main process uses this for every edit: normalise the incoming board,
   * run the same time-based roll/archive pass as `archiveDue`, and write once
   * instead of save → read → save.
   */
  const saveAndArchive = (input: unknown, at = now()): BoardData => {
    const data = normalizeBoard(input)
    const next = applyArchive(data, at).board
    writeAtomic(next, { backup: !skipNextBackupRotation })
    skipNextBackupRotation = false
    hasLoaded = true
    lastNotice = null
    return next
  }

  /**
   * Runs at startup and when the local day changes. It also stamps legacy KO
   * tasks that predate `completedAt`, rolls daily tasks into the new day, and
   * archives non-daily KO tasks after their completion day.
   */
  const archiveDue = (at = now()): ArchiveResult => {
    const board = load()
    const result = applyArchive(board, at)
    if (result.changed) {
      writeAtomic(result.board, { backup: !skipNextBackupRotation })
      skipNextBackupRotation = false
    }
    return result
  }

  return { file, load, save, saveAndArchive, archiveDue, notice }
}
