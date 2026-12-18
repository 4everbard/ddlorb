import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'

import {
  formatDueAt,
  isDone,
  localDateKey,
  progressOf,
  type Annotation,
  type ArchivedTask,
  type Note,
  type Task
} from '../../shared/tasks'
import { MonthCalendar, monthStart } from './Calendar'
import { TrashIcon } from './icons'

const WEEKDAYS = ['日', '一', '二', '三', '四', '五', '六']

const pad = (value: number): string => String(value).padStart(2, '0')

function dayLabel(key: string): string {
  const [, month, day] = key.split('-')
  return `${month}.${day}`
}

function weekdayLabel(key: string): string {
  const date = new Date(`${key}T00:00:00`)
  if (Number.isNaN(date.getTime())) return ''
  return `周${WEEKDAYS[date.getDay()]}`
}

function timeLabel(iso: string): string {
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return ''
  return `${pad(date.getHours())}:${pad(date.getMinutes())}`
}

/** A task that already reached 100%; archived ones are rendered the same. */
type CompletedTask = {
  id: string
  title: string
  completedAt: string
  archived: boolean
  dueAt: string | null
  origin: Task | ArchivedTask
}

type SectionKey = 'markers' | 'completed' | 'incomplete' | 'notes'

type CalendarViewProps = {
  tasks: Task[]
  archived: ArchivedTask[]
  notes: Note[]
  annotations: Annotation[]
  ready: boolean
  onAddAnnotation: (date: string, text: string) => void
  onUpdateAnnotation: (id: string, text: string) => void
  onRequestDeleteAnnotation: (annotation: Annotation) => void
  onRequestDeleteTask: (task: Task) => void
  onRequestDeleteArchived: (task: ArchivedTask) => void
  onRequestDeleteNote: (note: Note) => void
  onJumpToTask: (taskId: string) => void
  onJumpToNote: (noteId: string) => void
}

function CalGroup({
  id,
  title,
  count,
  collapsed,
  onToggle,
  children
}: {
  id: SectionKey
  title: string
  count: number
  collapsed: boolean
  onToggle: () => void
  children: ReactNode
}) {
  return (
    <section
      className={`cal-card ${collapsed ? 'collapsed' : ''}`}
      data-cal-group={id}
    >
      <button
        className="cal-card-head"
        type="button"
        onClick={onToggle}
        aria-expanded={!collapsed}
      >
        <span className="cal-card-title">{title}</span>
        <span className="cal-card-count">{count}</span>
        <span className="cal-card-arrow" aria-hidden="true">
          {collapsed ? '▸' : '▾'}
        </span>
      </button>
      {!collapsed && <div className="cal-card-body">{children}</div>}
    </section>
  )
}

export function CalendarView({
  tasks,
  archived,
  notes,
  annotations,
  ready,
  onAddAnnotation,
  onUpdateAnnotation,
  onRequestDeleteAnnotation,
  onRequestDeleteTask,
  onRequestDeleteArchived,
  onRequestDeleteNote,
  onJumpToTask,
  onJumpToNote
}: CalendarViewProps) {
  const [month, setMonth] = useState(() => monthStart(new Date()))
  const [day, setDay] = useState(() => localDateKey(new Date()))
  const [collapsed, setCollapsed] = useState<Record<SectionKey, boolean>>({
    markers: false,
    completed: false,
    incomplete: false,
    notes: false
  })
  const [adding, setAdding] = useState(false)
  const [addText, setAddText] = useState('')
  const [editingId, setEditingId] = useState<string | null>(null)
  const [editText, setEditText] = useState('')
  const skipEditBlurRef = useRef(false)

  // Changing the day closes any in-progress add / edit for the old day.
  useEffect(() => {
    skipEditBlurRef.current = false
    setAdding(false)
    setAddText('')
    setEditingId(null)
    setEditText('')
  }, [day])

  const marked = useMemo(() => {
    const set = new Set<string>()
    for (const annotation of annotations) set.add(annotation.date)
    return set
  }, [annotations])

  // v0.2 §3.3: the grid shows up to four shape-coded marks per day.
  const completedDays = useMemo(() => {
    const set = new Set<string>()
    for (const task of tasks) {
      if (task.completedAt) set.add(localDateKey(task.completedAt))
    }
    for (const task of archived) {
      if (task.completedAt) set.add(localDateKey(task.completedAt))
    }
    return set
  }, [archived, tasks])

  const unfinishedDays = useMemo(() => {
    const set = new Set<string>()
    for (const task of tasks) {
      if (isDone(task) || !task.dueAt) continue
      set.add(localDateKey(task.dueAt))
    }
    return set
  }, [tasks])

  const noteDays = useMemo(() => {
    // A note lands wherever a linked task lands: completion day when done,
    // due day while unfinished. Notes with no linked task never land.
    const landing = new Map<string, string>()
    for (const task of tasks) {
      if (task.completedAt) {
        landing.set(task.id, localDateKey(task.completedAt))
      } else if (!isDone(task) && task.dueAt) {
        landing.set(task.id, localDateKey(task.dueAt))
      }
    }
    for (const task of archived) {
      if (task.completedAt) {
        landing.set(task.id, localDateKey(task.completedAt))
      }
    }
    const set = new Set<string>()
    for (const note of notes) {
      for (const id of note.taskIds) {
        const key = landing.get(id)
        if (key) {
          set.add(key)
          break
        }
      }
    }
    return set
  }, [archived, notes, tasks])

  const completed = useMemo(() => {
    const list: CompletedTask[] = []
    for (const task of archived) {
      if (!task.completedAt) continue
      list.push({
        id: task.id,
        title: task.title,
        completedAt: task.completedAt,
        archived: true,
        dueAt: task.dueAt,
        origin: task
      })
    }
    for (const task of tasks) {
      if (!task.completedAt) continue
      list.push({
        id: task.id,
        title: task.title,
        completedAt: task.completedAt,
        archived: false,
        dueAt: task.dueAt,
        origin: task
      })
    }
    return list
  }, [archived, tasks])

  const dayAnnotations = useMemo(
    () =>
      annotations
        .filter((annotation) => annotation.date === day)
        .sort((a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt)),
    [annotations, day]
  )

  const dayCompleted = useMemo(
    () =>
      completed
        .filter((task) => localDateKey(task.completedAt) === day)
        .sort((a, b) => Date.parse(b.completedAt) - Date.parse(a.completedAt)),
    [completed, day]
  )

  const dayIncomplete = useMemo(
    () =>
      tasks
        .filter(
          (task) =>
            !isDone(task) && task.dueAt && localDateKey(task.dueAt) === day
        )
        .sort(
          (a, b) => Date.parse(a.dueAt ?? '') - Date.parse(b.dueAt ?? '')
        ),
    [day, tasks]
  )

  const dayNotes = useMemo(() => {
    const taskIds = new Set<string>()
    for (const task of dayCompleted) taskIds.add(task.id)
    for (const task of dayIncomplete) taskIds.add(task.id)
    if (taskIds.size === 0) return []
    const seen = new Set<string>()
    const list: Note[] = []
    for (const note of notes) {
      if (seen.has(note.id)) continue
      if (!note.taskIds.some((id) => taskIds.has(id))) continue
      seen.add(note.id)
      list.push(note)
    }
    return list.sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt))
  }, [dayCompleted, dayIncomplete, notes])

  const toggle = (key: SectionKey): void => {
    setCollapsed((current) => ({ ...current, [key]: !current[key] }))
  }

  const closeAdd = (): void => {
    setAdding(false)
    setAddText('')
  }

  const submitAdd = (): void => {
    const value = addText.trim()
    if (!value) {
      closeAdd()
      return
    }
    onAddAnnotation(day, value)
    closeAdd()
  }

  const startEdit = (annotation: Annotation): void => {
    skipEditBlurRef.current = false
    setEditingId(annotation.id)
    setEditText(annotation.text)
  }

  const commitEdit = (annotation: Annotation): void => {
    skipEditBlurRef.current = true
    const value = editText.trim()
    if (value && value !== annotation.text) {
      onUpdateAnnotation(annotation.id, value)
    }
    setEditingId(null)
    setEditText('')
  }

  const cancelEdit = (): void => {
    skipEditBlurRef.current = true
    setEditingId(null)
    setEditText('')
  }

  const changeMonth = (next: Date): void => {
    setMonth(next)
    // Keep the detail pane on a day that exists in the displayed month.
    setDay(localDateKey(next))
  }

  const empty =
    dayAnnotations.length === 0 &&
    dayCompleted.length === 0 &&
    dayIncomplete.length === 0 &&
    dayNotes.length === 0

  return (
    <section className="calendar-view">
      <div className="view-head">
        <div>
          <div className="view-kicker">CALENDAR</div>
          <h2 className="view-title">日历</h2>
        </div>
      </div>

      {!ready ? null : (
        <>
          <MonthCalendar
            month={month}
            onMonthChange={changeMonth}
            marked={marked}
            completed={completedDays}
            incomplete={unfinishedDays}
            noted={noteDays}
            selected={day}
            onSelect={setDay}
          />

          <p className="view-note">
            点一天查看当天内容；左上角
            <span className="cal-mark cal-mark-annotation" aria-hidden="true" />
            标注
            <span className="cal-mark cal-mark-completed" aria-hidden="true" />
            已完成
            <span className="cal-mark cal-mark-incomplete" aria-hidden="true" />
            未完成
            <span className="cal-mark cal-mark-note" aria-hidden="true" />
            笔记。
          </p>

          <div className="cal-day-heading">
            <strong>{dayLabel(day)}</strong>
            <span>{weekdayLabel(day)}</span>
          </div>

          {empty && (
            <div className="view-empty">
              <span className="view-empty-mark">◇</span>
              <p>这一天没有内容。加个标注，或去任务栏记一件。</p>
            </div>
          )}

          <div className="cal-cards">
            {dayAnnotations.length > 0 && (
              <CalGroup
                id="markers"
                title="标注"
                count={dayAnnotations.length}
                collapsed={collapsed.markers}
                onToggle={() => toggle('markers')}
              >
                {dayAnnotations.map((annotation) => (
                  <div className="cal-item cal-annot" key={annotation.id}>
                    <span className="cal-annot-dot" aria-hidden="true" />
                    {editingId === annotation.id ? (
                      <input
                        className="cal-inline-input"
                        value={editText}
                        autoFocus
                        aria-label="标注文字"
                        onChange={(event) => setEditText(event.target.value)}
                        onKeyDown={(event) => {
                          if (event.nativeEvent.isComposing) return
                          if (event.key === 'Enter') {
                            event.preventDefault()
                            commitEdit(annotation)
                          }
                          if (event.key === 'Escape') {
                            event.preventDefault()
                            event.stopPropagation()
                            cancelEdit()
                          }
                        }}
                        onBlur={() => {
                          if (skipEditBlurRef.current) {
                            skipEditBlurRef.current = false
                            return
                          }
                          commitEdit(annotation)
                        }}
                      />
                    ) : (
                      <button
                        className="cal-annot-text cal-annot-edit"
                        type="button"
                        title="点击编辑标注"
                        onClick={() => startEdit(annotation)}
                      >
                        {annotation.text || '（空标注）'}
                      </button>
                    )}
                    <button
                      className="cal-row-action mini icon-only"
                      type="button"
                      title="删除标注"
                      aria-label={`删除标注 ${annotation.text || '空标注'}`}
                      onClick={() => onRequestDeleteAnnotation(annotation)}
                    >
                      <TrashIcon />
                    </button>
                  </div>
                ))}
              </CalGroup>
            )}

            {dayCompleted.length > 0 && (
              <CalGroup
                id="completed"
                title="已完成 / 归档任务"
                count={dayCompleted.length}
                collapsed={collapsed.completed}
                onToggle={() => toggle('completed')}
              >
                {dayCompleted.map((task) => (
                  <div className="cal-item cal-task" key={task.id}>
                    <div className="cal-item-main">
                      <span className="cal-item-title">{task.title}</span>
                      <span className="cal-item-meta">
                        完成 {timeLabel(task.completedAt)}
                        {task.archived ? ' · 已归档' : ''}
                        {task.dueAt
                          ? ` · 截止 ${formatDueAt(task.dueAt)}`
                          : ''}
                      </span>
                    </div>
                    <button
                      className="cal-row-action mini icon-only"
                      type="button"
                      title="删除任务"
                      aria-label={`删除任务 ${task.title}`}
                      onClick={() =>
                        task.archived
                          ? onRequestDeleteArchived(task.origin as ArchivedTask)
                          : onRequestDeleteTask(task.origin as Task)
                      }
                    >
                      <TrashIcon />
                    </button>
                  </div>
                ))}
              </CalGroup>
            )}

            {dayIncomplete.length > 0 && (
              <CalGroup
                id="incomplete"
                title="未完成任务"
                count={dayIncomplete.length}
                collapsed={collapsed.incomplete}
                onToggle={() => toggle('incomplete')}
              >
                {dayIncomplete.map((task) => (
                  <div className="cal-item cal-task" key={task.id}>
                    <button
                      className="cal-item-main cal-jump"
                      type="button"
                      title="跳到任务栏"
                      onClick={() => onJumpToTask(task.id)}
                    >
                      <span className="cal-item-title">{task.title}</span>
                      <span className="cal-item-meta">
                        截止 {formatDueAt(task.dueAt)}
                        {` · 进度 ${progressOf(task)}%`}
                      </span>
                    </button>
                    <button
                      className="cal-row-action mini icon-only"
                      type="button"
                      title="删除任务"
                      aria-label={`删除任务 ${task.title}`}
                      onClick={() => onRequestDeleteTask(task)}
                    >
                      <TrashIcon />
                    </button>
                  </div>
                ))}
              </CalGroup>
            )}

            {dayNotes.length > 0 && (
              <CalGroup
                id="notes"
                title="笔记"
                count={dayNotes.length}
                collapsed={collapsed.notes}
                onToggle={() => toggle('notes')}
              >
                {dayNotes.map((note) => (
                  <div className="cal-item cal-note" key={note.id}>
                    <button
                      className="cal-note-text cal-jump"
                      type="button"
                      title="跳到笔记栏"
                      onClick={() => onJumpToNote(note.id)}
                    >
                      {note.text.trim() || '（空笔记）'}
                    </button>
                    <button
                      className="cal-row-action mini icon-only"
                      type="button"
                      title="删除笔记"
                      aria-label={`删除笔记 ${note.text.trim().slice(0, 12)}`}
                      onClick={() => onRequestDeleteNote(note)}
                    >
                      <TrashIcon />
                    </button>
                  </div>
                ))}
              </CalGroup>
            )}
          </div>

          <button
            className={`cal-fab ${adding ? 'on' : ''}`}
            type="button"
            title="给这一天加标注"
            aria-label="添加标注"
            onClick={() => (adding ? closeAdd() : setAdding(true))}
          >
            ＋
          </button>

          {adding && (
            <div className="cal-add">
              <div className="cal-add-head">
                给 {dayLabel(day)} 加标注
              </div>
              <form
                onSubmit={(event) => {
                  event.preventDefault()
                  submitAdd()
                }}
              >
                <input
                  className="cal-add-input"
                  value={addText}
                  autoFocus
                  placeholder="标注内容，回车保存"
                  aria-label="标注内容"
                  onChange={(event) => setAddText(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.nativeEvent.isComposing) return
                    if (event.key === 'Escape') {
                      event.preventDefault()
                      event.stopPropagation()
                      closeAdd()
                    }
                  }}
                />
              </form>
            </div>
          )}
        </>
      )}
    </section>
  )
}
