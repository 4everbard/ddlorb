/**
 * Task model shared by the Electron main process and both renderer windows.
 *
 * L0 stored `due` as a free-text label and an `overdue` boolean. L1 adds a real
 * `dueAt` ISO timestamp so deadlines can be edited and overdue can be computed.
 * `dueLabel` is only kept for normalising data written by the L0 renderer.
 */

export type Task = {
  id: string
  title: string
  dueAt: string | null
  dueLabel?: string
  daily: boolean
  /** 0=Sunday..6=Saturday; null when the task is not a weekly recurrence. */
  weeklyDay: number | null
  /** Progress in percent, always set by hand (v0.2 removed subtasks). */
  manual: number
  /** Set when the task first becomes 100%; cleared when it is reopened. */
  completedAt: string | null
  /** Pinned tasks are shown before the rest of the list. */
  pinned: boolean
}

export type ArchivedTask = Task & {
  completedAt: string
  archivedAt: string
}

/** Unified long-form note; absorbs the old diary and memo concepts. */
export type Note = {
  id: string
  text: string
  /** 0 ids = standalone note/diary; 1..n = many-to-many task links. */
  taskIds: string[]
  createdAt: string
  updatedAt: string
}

/** A red dot on one calendar day. Visual only: no reminder, no colour field. */
export type Annotation = {
  id: string
  /** Local `YYYY-MM-DD`. */
  date: string
  text: string
  createdAt: string
}

export type BoardData = {
  tasks: Task[]
  archived: ArchivedTask[]
  notes: Note[]
  annotations: Annotation[]
}

export type BoardSection = keyof BoardData

/**
 * Something the storage layer had to work around while reading `tasks.json`.
 * The panel shows it instead of silently dropping data.
 */
export type DataNotice =
  | {
      kind: 'quarantined'
      /** Renamed file, or null when the rename itself failed. */
      path: string | null
      message: string
    }
  | {
      kind: 'recovered'
      /** Renamed damaged file, or null when the rename itself failed. */
      path: string | null
      backupPath: string
      message: string
    }
  | {
      kind: 'sections'
      sections: BoardSection[]
      message: string
    }

const pad = (value: number): string => String(value).padStart(2, '0')

/** End of a local day, used by the "今天 / 明天" deadline presets. */
export function endOfDayIso(offsetDays = 0, now = new Date()): string {
  const date = new Date(now)
  date.setDate(date.getDate() + offsetDays)
  date.setHours(23, 59, 59, 999)
  return date.toISOString()
}

/**
 * A brand-new profile starts with an empty board.
 *
 * Older builds seeded four demo tasks into the real data file on first launch;
 * that looked like real data and showed up on the very first screen. Demo
 * content for screenshots is injected by the screenshot script into its own
 * throwaway profile instead.
 */
export function createEmptyBoard(): BoardData {
  return {
    tasks: [],
    archived: [],
    notes: [],
    annotations: []
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value && typeof value === 'object' && !Array.isArray(value))
}

function cleanText(value: unknown, fallback: string): string {
  return typeof value === 'string' && value.trim() ? value.trim() : fallback
}

function parseDueAt(value: unknown): string | null {
  if (typeof value !== 'string' || !value.trim()) return null
  const timestamp = Date.parse(value)
  if (!Number.isFinite(timestamp)) return null
  return new Date(timestamp).toISOString()
}

function clampPercent(value: unknown): number {
  const number = Number(value)
  if (!Number.isFinite(number)) return 0
  return Math.max(0, Math.min(100, Math.round(number)))
}

function uniqueId(base: string, seen: Set<string>): string {
  let id = base
  let suffix = 2
  while (seen.has(id)) {
    id = `${base}-${suffix}`
    suffix += 1
  }
  seen.add(id)
  return id
}

export function normalizeTask(input: unknown, index = 0): Task | null {
  if (!isRecord(input)) return null
  const dueAt = parseDueAt(input.dueAt)
  const legacyLabel =
    !dueAt && typeof input.due === 'string' && input.due.trim()
      ? input.due.trim()
      : undefined
  const daily = Boolean(input.daily)
  const weeklyDay =
    !daily &&
    typeof input.weeklyDay === 'number' &&
    Number.isInteger(input.weeklyDay) &&
    input.weeklyDay >= 0 &&
    input.weeklyDay <= 6
      ? input.weeklyDay
      : null
  const task: Task = {
    id: cleanText(input.id, `task-${index + 1}`),
    title: cleanText(input.title, '未命名任务'),
    dueAt,
    daily,
    weeklyDay,
    manual: clampPercent(input.manual),
    completedAt: parseDueAt(input.completedAt),
    pinned: Boolean(input.pinned)
  }
  if (legacyLabel) task.dueLabel = legacyLabel
  return task
}

/**
 * Accepts an untrusted JSON payload and returns a safe task list.
 * A non-array root is a corrupt store, so callers can fall back to seed data.
 */
export function normalizeTasks(input: unknown): Task[] {
  if (!Array.isArray(input)) {
    throw new Error('tasks must be an array')
  }
  const seen = new Set<string>()
  const tasks: Task[] = []
  input.forEach((raw, index) => {
    const task = normalizeTask(raw, index)
    if (!task) return
    task.id = uniqueId(task.id, seen)
    tasks.push(task)
  })
  if (input.length > 0 && tasks.length === 0) {
    throw new Error('tasks contains no valid entries')
  }
  return tasks
}

export function localDateKey(value: string | Date = new Date()): string {
  const date = typeof value === 'string' ? new Date(value) : value
  if (Number.isNaN(date.getTime())) return ''
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(
    date.getDate()
  )}`
}

function normalizeDateKey(value: unknown): string | null {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return null
  }
  const date = new Date(`${value}T00:00:00`)
  if (Number.isNaN(date.getTime())) return null
  return localDateKey(date) === value ? value : null
}

function normalizeArchived(input: unknown): ArchivedTask[] {
  if (!Array.isArray(input)) return []
  const seen = new Set<string>()
  const archived: ArchivedTask[] = []
  input.forEach((raw, index) => {
    if (!isRecord(raw)) return
    const task = normalizeTask(raw, index)
    if (!task) return
    task.id = uniqueId(task.id, seen)
    const completedAt =
      parseDueAt(raw.completedAt) ??
      parseDueAt(raw.archivedAt) ??
      new Date(0).toISOString()
    archived.push({
      ...task,
      completedAt,
      archivedAt: parseDueAt(raw.archivedAt) ?? completedAt
    })
  })
  return archived
}

function normalizeTaskIds(input: unknown): string[] {
  if (!Array.isArray(input)) return []
  const seen = new Set<string>()
  const ids: string[] = []
  for (const value of input) {
    if (typeof value !== 'string') continue
    const id = value.trim()
    if (!id || seen.has(id)) continue
    seen.add(id)
    ids.push(id)
  }
  return ids
}

function normalizeNotes(input: unknown): Note[] {
  if (!Array.isArray(input)) return []
  const seen = new Set<string>()
  const notes: Note[] = []
  input.forEach((raw, index) => {
    if (!isRecord(raw)) return
    const createdAt =
      parseDueAt(raw.createdAt) ??
      parseDueAt(raw.updatedAt) ??
      new Date(0).toISOString()
    notes.push({
      id: uniqueId(cleanText(raw.id, `note-${index + 1}`), seen),
      text: typeof raw.text === 'string' ? raw.text : '',
      taskIds: normalizeTaskIds(raw.taskIds),
      createdAt,
      updatedAt: parseDueAt(raw.updatedAt) ?? createdAt
    })
  })
  return notes
}

function normalizeAnnotations(input: unknown): Annotation[] {
  if (!Array.isArray(input)) return []
  const seen = new Set<string>()
  const annotations: Annotation[] = []
  input.forEach((raw, index) => {
    if (!isRecord(raw)) return
    // An annotation without a valid local day has nowhere to render.
    const date = normalizeDateKey(raw.date)
    if (!date) return
    annotations.push({
      id: uniqueId(cleanText(raw.id, `annotation-${index + 1}`), seen),
      date,
      text: typeof raw.text === 'string' ? raw.text : '',
      createdAt: parseDueAt(raw.createdAt) ?? new Date(0).toISOString()
    })
  })
  return annotations
}

/**
 * Reads the v0.2 `{ tasks, archived, notes, annotations }` envelope and the
 * legacy L1 bare task array. No data migration: fields from retired models
 * (`subtasks`, `memos`, `groups`, `groupId`, `groupTitle`) are dropped on read;
 * the tasks / archive themselves stay.
 */
export function normalizeBoard(input: unknown): BoardData {
  if (Array.isArray(input)) {
    return {
      tasks: normalizeTasks(input),
      archived: [],
      notes: [],
      annotations: []
    }
  }
  if (!isRecord(input)) {
    throw new Error('board data must be an object or a task array')
  }
  // Notes / annotations / archive may be absent in older envelopes, but an
  // object without a tasks array is not a board. Treating `{}` as an empty
  // board would let the first edit overwrite a real data file and its backup.
  if (!Object.prototype.hasOwnProperty.call(input, 'tasks')) {
    throw new Error('board data has no tasks section')
  }
  return {
    tasks: normalizeTasks(input.tasks),
    archived: normalizeArchived(input.archived),
    notes: normalizeNotes(input.notes),
    annotations: normalizeAnnotations(input.annotations)
  }
}

export type BoardSectionsResult = {
  board: BoardData
  /** Sections that existed in the file but could not be read at all. */
  invalidSections: BoardSection[]
}

/**
 * Read-tolerant variant used by the store when loading from disk.
 *
 * A damaged section only resets that section; every other array is still read
 * entry by entry. This is why a broken `tasks` key must not quarantine notes,
 * annotations or the archive. Only a file that cannot be parsed as JSON at all
 * (or whose root is not an object / task array) is quarantined by the caller.
 */
export function normalizeBoardSections(
  input: unknown
): BoardSectionsResult {
  if (Array.isArray(input)) {
    try {
      return {
        board: {
          tasks: normalizeTasks(input),
          archived: [],
          notes: [],
          annotations: []
        },
        invalidSections: []
      }
    } catch {
      return {
        board: {
          tasks: [],
          archived: [],
          notes: [],
          annotations: []
        },
        invalidSections: ['tasks']
      }
    }
  }
  if (!isRecord(input)) {
    throw new Error('board data must be an object or a task array')
  }
  // An object without a tasks array is not a board envelope (for example `{}`).
  // Treat it as corrupt instead of silently loading an empty library.
  if (!Object.prototype.hasOwnProperty.call(input, 'tasks')) {
    throw new Error('board data has no tasks section')
  }

  const invalidSections: BoardSection[] = []
  const readSection = <T>(
    key: BoardSection,
    normalize: (value: unknown) => T[]
  ): T[] => {
    const raw = input[key]
    // Optional arrays may be omitted by older envelopes. `tasks` is required
    // above so a foreign or truncated object cannot masquerade as an empty board.
    if (raw === undefined) return []
    if (!Array.isArray(raw)) {
      invalidSections.push(key)
      return []
    }
    try {
      return normalize(raw)
    } catch {
      invalidSections.push(key)
      return []
    }
  }

  const board: BoardData = {
    tasks: readSection('tasks', normalizeTasks),
    archived: readSection('archived', normalizeArchived),
    notes: readSection('notes', normalizeNotes),
    annotations: readSection('annotations', normalizeAnnotations)
  }
  return { board, invalidSections }
}

/** v0.2: progress is always the hand-set value; nothing computes it. */
export function progressOf(task: Task): number {
  return Math.max(0, Math.min(100, Math.round(task.manual)))
}

export function isDone(task: Task): boolean {
  return progressOf(task) >= 100
}

/** A KO task is archived once its completion day has fully ended. */
export function shouldArchive(task: Task, now = new Date()): boolean {
  // Recurring tasks never enter the archive; the roll functions reset them.
  if (task.daily || task.weeklyDay !== null) return false
  if (!isDone(task) || !task.completedAt) return false
  return localDateKey(task.completedAt) < localDateKey(now)
}

/**
 * Rolls a completed daily task into the next day, and moves an overdue daily
 * deadline to today. Returns the same object when nothing changed.
 */
export function rollDailyTask(task: Task, now = new Date()): Task {
  if (!task.daily) return task

  const today = localDateKey(now)
  const completedBeforeToday = task.completedAt
    ? localDateKey(task.completedAt) < today
    : false
  const dueBeforeToday = task.dueAt
    ? localDateKey(task.dueAt) < today
    : false
  if (!completedBeforeToday && !dueBeforeToday) return task

  const next: Task = { ...task }
  if (completedBeforeToday) {
    next.completedAt = null
    next.manual = 0
  }
  if (dueBeforeToday && task.dueAt) {
    const due = new Date(task.dueAt)
    const rolled = new Date(now)
    if (isDateOnlyDue(task.dueAt)) {
      rolled.setHours(23, 59, 59, 999)
    } else {
      rolled.setHours(due.getHours(), due.getMinutes(), 0, 0)
    }
    next.dueAt = rolled.toISOString()
  }
  return next
}

/** Next occurrence of a weekday (0=Sun..6=Sat) at end of day. */
export function weeklyDueIso(
  weekday: number,
  now = new Date()
): string {
  const next = new Date(now)
  const delta = (weekday - next.getDay() + 7) % 7
  next.setDate(next.getDate() + delta)
  next.setHours(23, 59, 59, 999)
  return next.toISOString()
}

/**
 * Weekly recurrence: a completed task resets on its next weekday, and a missed
 * deadline moves to the coming occurrence. Between occurrences the task keeps
 * its KO / progress so it never archives mid-week.
 */
export function rollWeeklyTask(task: Task, now = new Date()): Task {
  if (task.weeklyDay === null) return task

  const today = localDateKey(now)
  const isDueDay = now.getDay() === task.weeklyDay
  const completedBeforeToday = task.completedAt
    ? localDateKey(task.completedAt) < today
    : false
  const dueBeforeToday = task.dueAt
    ? localDateKey(task.dueAt) < today
    : false
  if (!dueBeforeToday && !(isDueDay && completedBeforeToday)) return task

  const next: Task = { ...task }
  if (isDueDay && completedBeforeToday) {
    next.completedAt = null
    next.manual = 0
  }
  if (dueBeforeToday && task.dueAt) {
    next.dueAt = nextWeeklyDueIso(task.dueAt, task.weeklyDay, now)
  }
  return next
}

function nextWeeklyDueIso(
  currentDue: string,
  weekday: number,
  now: Date
): string {
  const due = new Date(currentDue)
  const dateOnly = isDateOnlyDue(currentDue)
  const candidate = new Date(now)
  const delta = (weekday - candidate.getDay() + 7) % 7
  candidate.setDate(candidate.getDate() + delta)
  if (dateOnly) {
    candidate.setHours(23, 59, 59, 999)
  } else {
    candidate.setHours(due.getHours(), due.getMinutes(), 0, 0)
    if (candidate.getTime() <= now.getTime()) {
      candidate.setDate(candidate.getDate() + 7)
    }
  }
  return candidate.toISOString()
}

/** True when the deadline is stored as an end-of-day date (no explicit time). */
export function isDateOnlyDue(iso: string | null): boolean {
  if (!iso) return false
  const due = new Date(iso)
  return (
    !Number.isNaN(due.getTime()) &&
    due.getHours() === 23 &&
    due.getMinutes() === 59
  )
}

export function remainingCount(tasks: Task[]): number {
  return tasks.filter((task) => !isDone(task)).length
}

export function averageProgress(tasks: Task[]): number {
  if (tasks.length === 0) return 0
  const total = tasks.reduce((sum, task) => sum + progressOf(task), 0)
  return Math.round(total / tasks.length)
}

function isSameDay(a: Date, b: Date): boolean {
  return (
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate()
  )
}

function addDays(date: Date, days: number): Date {
  const next = new Date(date)
  next.setDate(next.getDate() + days)
  return next
}

/** Compact label for an ISO timestamp, shared by task rows. */
export function formatDueAt(iso: string | null, now = new Date()): string {
  if (!iso) return '无截止'
  const due = new Date(iso)
  if (Number.isNaN(due.getTime())) return '无截止'

  const endOfDay = due.getHours() === 23 && due.getMinutes() === 59
  const time = `${pad(due.getHours())}:${pad(due.getMinutes())}`

  if (isSameDay(due, now)) return endOfDay ? '今天' : `今天 ${time}`
  if (isSameDay(due, addDays(now, 1))) {
    return endOfDay ? '明天' : `明天 ${time}`
  }
  if (isSameDay(due, addDays(now, -1))) {
    return endOfDay ? '昨天' : `昨天 ${time}`
  }

  const month = pad(due.getMonth() + 1)
  const date = pad(due.getDate())
  if (due.getFullYear() === now.getFullYear()) {
    return endOfDay ? `${month}.${date}` : `${month}.${date} ${time}`
  }
  return endOfDay
    ? `${due.getFullYear()}.${month}.${date}`
    : `${due.getFullYear()}.${month}.${date} ${time}`
}

/** Compact label used in the task row. */
export function formatTaskDue(task: Task, now = new Date()): string {
  if (!task.dueAt) return task.dueLabel ?? '无截止'
  const formatted = formatDueAt(task.dueAt, now)
  return formatted === '无截止' ? (task.dueLabel ?? '无截止') : formatted
}

/** Overdue is derived, never stored. Completed tasks never count as overdue. */
export function isTaskOverdue(task: Task, now = new Date()): boolean {
  if (!task.dueAt || isDone(task)) return false
  const due = Date.parse(task.dueAt)
  return Number.isFinite(due) && due < now.getTime()
}

/** `2026-10-24` for an `<input type="date">`. */
export function toDateLocal(iso: string | null): string {
  if (!iso) return ''
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return ''
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(
    date.getDate()
  )}`
}

/** `18:00`, or empty for an end-of-day date-only deadline. */
export function toTimeLocal(iso: string | null): string {
  if (!iso || isDateOnlyDue(iso)) return ''
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return ''
  return `${pad(date.getHours())}:${pad(date.getMinutes())}`
}

/**
 * Combines a local date with an optional time. An empty time means "end of
 * that day", which is how the date-only mode is stored. Empty date = no due.
 */
export function fromDateAndTimeLocal(
  date: string,
  time: string
): string | null {
  if (!date) return null
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return null
  const base = new Date(`${date}T00:00:00`)
  if (Number.isNaN(base.getTime()) || localDateKey(base) !== date) return null

  if (!time) {
    base.setHours(23, 59, 59, 999)
    return base.toISOString()
  }
  const match = time.match(/^(\d{2}):(\d{2})(?::(\d{2}))?$/)
  if (!match) return null
  const hours = Number(match[1])
  const minutes = Number(match[2])
  const seconds = match[3] ? Number(match[3]) : 0
  if (hours > 23 || minutes > 59 || seconds > 59) return null
  base.setHours(hours, minutes, seconds, 0)
  return base.toISOString()
}

/** `2026-10-24T18:00` for an `<input type="datetime-local">`. */
export function toDateTimeLocal(iso: string | null): string {
  if (!iso) return ''
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return ''
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(
    date.getDate()
  )}T${pad(date.getHours())}:${pad(date.getMinutes())}`
}

/** Parses a local datetime-local value; empty means "no deadline". */
export function fromDateTimeLocal(value: string): string | null {
  if (!value) return null
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return null
  return date.toISOString()
}
