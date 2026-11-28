import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type FormEvent,
  type PointerEvent as ReactPointerEvent
} from 'react'

import defaultOrb from './assets/ddlorb-logo.png'
import {
  averageProgress,
  formatTaskDue,
  fromDateAndTimeLocal,
  isDone,
  isTaskOverdue,
  localDateKey,
  progressOf,
  remainingCount,
  toDateLocal,
  toTimeLocal,
  weeklyDueIso,
  type Annotation,
  type ArchivedTask,
  type DataNotice,
  type Note,
  type Task
} from './store'
import { useTasks } from './useTasks'
import { DateTimeBox } from './DateTimeFields'
import { EditIcon, PinIcon, TrashIcon } from './icons'
import { CalendarView } from './CalendarView'
import { NotesView, NoteQuickAdd, type NoteFilter } from './NotesView'
import { SettingsView } from './SettingsView'
import { applyTheme } from './theme'
import { TabBar, type TabKey } from './TabBar'
import { DEFAULT_SETTINGS, type Settings } from '../../shared/settings'

const uid = (): string => Math.random().toString(36).slice(2, 9)

/** 0=Sunday..6=Saturday, matching Date.getDay(). */
const WEEKDAY_NAMES = ['日', '一', '二', '三', '四', '五', '六']

type RepeatChoice =
  | { kind: 'none' }
  | { kind: 'daily' }
  | { kind: 'weekly'; day: number }

const REPEAT_OPTIONS: Array<{ choice: RepeatChoice; label: string }> = [
  { choice: { kind: 'none' }, label: '不重复' },
  { choice: { kind: 'daily' }, label: '每天' },
  ...[1, 2, 3, 4, 5, 6, 0].map((day) => ({
    choice: { kind: 'weekly' as const, day },
    label: `每周${WEEKDAY_NAMES[day]}`
  }))
]

function repeatLabel(choice: RepeatChoice): string {
  if (choice.kind === 'daily') return '每天'
  if (choice.kind === 'weekly') return `每周${WEEKDAY_NAMES[choice.day]}`
  return '不重复'
}

/**
 * The whole bordered field is one button; the menu has no native select
 * arrow, so the "重复" label and value stay inside the same click target.
 */
function RepeatField({
  choice,
  onChange
}: {
  choice: RepeatChoice
  onChange: (choice: RepeatChoice) => void
}) {
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!open) return
    const onDown = (event: MouseEvent): void => {
      if (ref.current && !ref.current.contains(event.target as Node)) {
        setOpen(false)
      }
    }
    const onKey = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') setOpen(false)
    }
    window.addEventListener('mousedown', onDown)
    window.addEventListener('keydown', onKey)
    return () => {
      window.removeEventListener('mousedown', onDown)
      window.removeEventListener('keydown', onKey)
    }
  }, [open])

  return (
    <div className="repeat-field" ref={ref}>
      <button
        className="repeat-field-btn"
        type="button"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={`重复：${repeatLabel(choice)}`}
        onClick={() => setOpen((value) => !value)}
      >
        <span className="repeat-field-label">重复</span>
        <span className="repeat-field-value">{repeatLabel(choice)}</span>
      </button>
      {open && (
        <div className="repeat-menu" role="listbox" aria-label="重复方式">
          {REPEAT_OPTIONS.map((option) => (
            <button
              className={`repeat-option ${
                repeatLabel(option.choice) === repeatLabel(choice) ? 'on' : ''
              }`}
              type="button"
              role="option"
              aria-selected={
                repeatLabel(option.choice) === repeatLabel(choice)
              }
              key={option.label}
              onClick={() => {
                onChange(option.choice)
                setOpen(false)
              }}
            >
              {option.label}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}

const notePreview = (note: Note): string => {
  const trimmed = note.text.trim()
  if (!trimmed) return '（空笔记）'
  return trimmed.length > 16 ? `${trimmed.slice(0, 16)}…` : trimmed
}

const annotationPreview = (annotation: Annotation): string => {
  const trimmed = annotation.text.trim()
  if (!trimmed) return '（空标注）'
  return trimmed.length > 12 ? `${trimmed.slice(0, 12)}…` : trimmed
}

const noteFirstLine = (note: Note): string => {
  const line = note.text.split('\n').find((item) => item.trim()) ?? ''
  const trimmed = line.trim()
  if (!trimmed) return '（空笔记）'
  return trimmed.length > 24 ? `${trimmed.slice(0, 24)}…` : trimmed
}


type ConfirmDelete =
  | { kind: 'task'; task: Task }
  | { kind: 'bulk'; ids: string[] }
  | { kind: 'archived'; task: ArchivedTask }
  | { kind: 'annotation'; annotation: Annotation }
  | { kind: 'note'; note: Note }

type SortDrag = { kind: 'task'; id: string }

function formatDate(now: Date): {
  monthDay: string
  year: string
  weekday: string
} {
  const weekday = new Intl.DateTimeFormat('en-US', { weekday: 'short' })
    .format(now)
    .toUpperCase()
  const month = String(now.getMonth() + 1).padStart(2, '0')
  const date = String(now.getDate()).padStart(2, '0')
  return {
    monthDay: `${month}.${date}`,
    year: String(now.getFullYear()),
    weekday
  }
}

function App() {
  const role = new URLSearchParams(window.location.search).get('win')
  return role === 'ball' ? <Ball /> : <Panel />
}

function Ball() {
  const [hover, setHover] = useState(false)
  const [orbUrl, setOrbUrl] = useState<string | null>(null)
  const [orbCrop, setOrbCrop] = useState({ zoom: 1, x: 0, y: 0 })
  const [orbRing, setOrbRing] = useState(true)
  const dragRef = useRef<{ pointerId: number } | null>(null)
  const { tasks } = useTasks({ readOnly: true })

  // The ball window follows the same accent / text colours and orb image as
  // the panel, refreshed whenever the main process broadcasts a settings save.
  useEffect(() => {
    const settingsApi = window.mikuboard?.settings
    const orbApi = window.mikuboard?.orb
    let alive = true
    const refreshOrb = (): void => {
      void orbApi
        ?.get()
        .then((url) => {
          if (alive) setOrbUrl(url)
        })
        .catch(() => {
          // The built-in orb stays as a fallback.
        })
    }
    void settingsApi
      ?.get()
      .then((loaded) => {
        if (!alive) return
        applyTheme(loaded.accentColor, loaded.foregroundColor)
        setOrbCrop({
          zoom: loaded.orbZoom,
          x: loaded.orbX,
          y: loaded.orbY
        })
        setOrbRing(loaded.orbRing)
        refreshOrb()
      })
      .catch(() => {
        // Defaults already apply.
      })
    const unsubscribe = settingsApi?.onChanged?.((next) => {
      applyTheme(next.accentColor, next.foregroundColor)
      setOrbCrop({ zoom: next.orbZoom, x: next.orbX, y: next.orbY })
      setOrbRing(next.orbRing)
      refreshOrb()
    })
    return () => {
      alive = false
      unsubscribe?.()
    }
  }, [])
  const summary = useMemo(
    () => ({
      remaining: remainingCount(tasks),
      pct: averageProgress(tasks)
    }),
    [tasks]
  )

  const onPointerDown = (event: ReactPointerEvent<HTMLDivElement>): void => {
    if (event.button !== 0 || dragRef.current) return
    event.preventDefault()
    dragRef.current = { pointerId: event.pointerId }
    try {
      event.currentTarget.setPointerCapture(event.pointerId)
    } catch {
      // Capture is a convenience; the main process tracks the cursor itself.
    }
    window.mikuboard?.dragStart()
  }

  const finishDrag = (
    event: ReactPointerEvent<HTMLDivElement>,
    openPanelIfClick: boolean
  ): void => {
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      try {
        event.currentTarget.releasePointerCapture(event.pointerId)
      } catch {
        // The window may have moved enough to drop capture already.
      }
    }
    endDrag(openPanelIfClick)
  }

  const endDrag = (openPanelIfClick: boolean): void => {
    if (!dragRef.current) return
    dragRef.current = null
    const api = window.mikuboard
    if (!api?.dragEnd) return
    void api
      .dragEnd()
      .then((moved) => {
        if (openPanelIfClick && !moved) api.togglePanel?.()
      })
      .catch(() => {
        // A failed drag-end must not throw into React's event handler.
      })
  }

  // Pointer capture can be dropped when the window moves under the cursor.
  // Keep a window-level fallback so a release still ends the drag.
  useEffect(() => {
    const onUp = (): void => endDrag(true)
    const onCancel = (): void => endDrag(false)
    window.addEventListener('pointerup', onUp)
    window.addEventListener('pointercancel', onCancel)
    window.addEventListener('mouseup', onUp)
    return () => {
      window.removeEventListener('pointerup', onUp)
      window.removeEventListener('pointercancel', onCancel)
      window.removeEventListener('mouseup', onUp)
    }
  }, [])

  return (
    <div
      className={`ball-root ${hover ? 'hover' : ''}`}
      onMouseEnter={() => setHover(true)}
      onMouseLeave={() => setHover(false)}
      onPointerDown={onPointerDown}
      onPointerUp={(event) => finishDrag(event, true)}
      onPointerCancel={(event) => finishDrag(event, false)}
      aria-label={`DDLORB 悬浮球，${summary.remaining} 件待办，进度 ${summary.pct}%，单击打开`}
    >
      <div
        className="orb"
        data-pct={summary.pct}
        data-remaining={summary.remaining}
      >
        {orbRing && (
          <span
            className="orb-ring"
            style={{ '--p': summary.pct } as CSSProperties}
          />
        )}
        <span className="orb-core">
          <img
            className="orb-art"
            src={orbUrl ?? defaultOrb}
            alt=""
            draggable={false}
            style={{
              transform: `translate(${orbCrop.x}%, ${orbCrop.y}%) scale(${orbCrop.zoom})`
            }}
          />
        </span>
      </div>
    </div>
  )
}

function DragHandle({
  label,
  onPointerDown
}: {
  label: string
  onPointerDown: (event: ReactPointerEvent<HTMLButtonElement>) => void
}) {
  return (
    <button
      className="drag-handle"
      type="button"
      title="按住拖动排序"
      aria-label={label}
      onPointerDown={onPointerDown}
    >
      <span />
      <span />
      <span />
    </button>
  )
}

function Panel() {
  const {
    tasks,
    archived,
    notes,
    annotations,
    ready,
    setTasks,
    setArchived,
    setNotes,
    setAnnotations
  } = useTasks()
  const [tab, setTab] = useState<TabKey>('tasks')
  const [multiSelect, setMultiSelect] = useState(false)
  const [selectedIds, setSelectedIds] = useState<string[]>([])
  const [openIds, setOpenIds] = useState<string[]>(['t1'])
  const [title, setTitle] = useState('')
  const [customDueDate, setCustomDueDate] = useState('')
  const [customDueTime, setCustomDueTime] = useState('')
  const [daily, setDaily] = useState(false)
  const [weeklyDay, setWeeklyDay] = useState<number | null>(null)
  const [now, setNow] = useState(() => new Date())
  // The header date keys off the local day so an open panel rolls over at
  // midnight instead of showing yesterday until the next mount.
  const dateKey = localDateKey(now)
  const date = useMemo(() => formatDate(now), [dateKey])
  const [confirmDelete, setConfirmDelete] = useState<ConfirmDelete | null>(
    null
  )
  const [editingTaskId, setEditingTaskId] = useState<string | null>(null)
  const [editTitle, setEditTitle] = useState('')
  const [sortDrag, setSortDrag] = useState<SortDrag | null>(null)
  const [openNoteId, setOpenNoteId] = useState<string | null>(null)
  const [noteDraft, setNoteDraft] = useState('')
  const [noteLinkTaskIds, setNoteLinkTaskIds] = useState<string[]>([])
  const [noteFilter, setNoteFilter] = useState<NoteFilter>({ kind: 'all' })
  const [settings, setSettings] = useState<Settings>(DEFAULT_SETTINGS)
  const [orbUrl, setOrbUrl] = useState<string | null>(null)
  const [orbMessage, setOrbMessage] = useState<string | null>(null)
  const [orbBusy, setOrbBusy] = useState(false)
  const [linkPanelOpen, setLinkPanelOpen] = useState(false)
  const [dataNotice, setDataNotice] = useState<DataNotice | null>(null)
  const addRef = useRef<HTMLInputElement>(null)
  const dragRef = useRef<{ id: string; rect: DOMRect } | null>(null)
  const confirmOpenRef = useRef(false)
  const linkPanelOpenRef = useRef(false)
  const skipTitleBlur = useRef(false)

  confirmOpenRef.current = Boolean(confirmDelete)
  linkPanelOpenRef.current = linkPanelOpen

  const selectedSet = useMemo(() => new Set(selectedIds), [selectedIds])

  // Pinned tasks stay above the rest; everything else keeps its manual order.
  const orderedTasks = useMemo(() => {
    if (!tasks.some((task) => task.pinned)) return tasks
    return [
      ...tasks.filter((task) => task.pinned),
      ...tasks.filter((task) => !task.pinned)
    ]
  }, [tasks])
  const allSelected =
    tasks.length > 0 && selectedIds.length === tasks.length

  useEffect(() => {
    if (!multiSelect) return
    setSelectedIds((current) => {
      const valid = current.filter((id) =>
        tasks.some((task) => task.id === id)
      )
      return valid.length === current.length ? current : valid
    })
  }, [tasks, multiSelect])

  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 30_000)
    return () => window.clearInterval(timer)
  }, [])

  // Escape is owned entirely by the renderer (the main process no longer hides
  // the panel on a global key event). Priority: confirm layer → link layer →
  // open popover (its own listener closes it) → text field → close the panel.
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent): void => {
      const target = event.target as HTMLElement | null
      const typing =
        target?.tagName === 'INPUT' ||
        target?.tagName === 'TEXTAREA' ||
        Boolean(target?.isContentEditable)
      if (event.key === 'Escape') {
        if (confirmOpenRef.current) {
          event.preventDefault()
          setConfirmDelete(null)
          return
        }
        if (linkPanelOpenRef.current) {
          event.preventDefault()
          setLinkPanelOpen(false)
          return
        }
        // Date / time / repeat / note-link menus register their own Escape
        // listener; closing only the menu must not also close the panel.
        if (
          document.querySelector(
            '.date-menu, .time-menu, .repeat-menu, .note-task-menu'
          )
        ) {
          return
        }
        if (typing) return
        window.mikuboard?.closePanel()
        return
      }
      if (
        !typing &&
        !confirmOpenRef.current &&
        !linkPanelOpenRef.current &&
        event.key.toLowerCase() === 'n'
      ) {
        event.preventDefault()
        setTab('tasks')
        setMultiSelect(false)
        setSelectedIds([])
        window.setTimeout(() => addRef.current?.focus(), 0)
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [])

  // Storage warnings from the main process: a quarantined file or a skipped
  // section is surfaced here instead of silently reseeding.
  useEffect(() => {
    let alive = true
    void window.mikuboard?.tasks
      ?.getNotice()
      .then((notice) => {
        if (alive) setDataNotice(notice)
      })
      .catch(() => {
        // A missing notice must not block the panel.
      })
    return () => {
      alive = false
    }
  }, [])

  // Font scale lives in settings.json; the panel only maps it to a CSS var.
  useEffect(() => {
    const api = window.mikuboard?.settings
    if (!api) return
    let alive = true
    void api
      .get()
      .then((loaded) => {
        if (alive) setSettings(loaded)
      })
      .catch((reason) => {
        console.error('[mikuboard] settings:get failed', reason)
      })
    return () => {
      alive = false
    }
  }, [])

  // Theme colours are derived in one place; null means "keep the defaults".
  useEffect(() => {
    applyTheme(settings.accentColor, settings.foregroundColor)
  }, [settings.accentColor, settings.foregroundColor])

  // The preview follows the same data URL the ball window renders.
  useEffect(() => {
    const api = window.mikuboard?.orb
    if (!api) return
    let alive = true
    void api
      .get()
      .then((url) => {
        if (alive) setOrbUrl(url)
      })
      .catch(() => {
        // The built-in orb is the fallback.
      })
    return () => {
      alive = false
    }
  }, [settings.orbImage])

  // Settings can change in another window (a picked orb, a tray action); keep
  // this panel in sync with the main process broadcast.
  useEffect(() => {
    const api = window.mikuboard?.settings
    if (!api?.onChanged) return
    return api.onChanged((next) => setSettings(next))
  }, [])

  // A deleted task leaves no chip for its filter; fall back to "全部".
  useEffect(() => {
    if (noteFilter.kind !== 'task') return
    const exists =
      tasks.some((task) => task.id === noteFilter.taskId) ||
      archived.some((task) => task.id === noteFilter.taskId)
    if (!exists) setNoteFilter({ kind: 'all' })
  }, [archived, noteFilter, tasks])

  // Same for the quick-add links: deleting a task drops its preselection.
  useEffect(() => {
    if (noteLinkTaskIds.length === 0) return
    const next = noteLinkTaskIds.filter((id) =>
      tasks.some((task) => task.id === id)
    )
    if (next.length !== noteLinkTaskIds.length) setNoteLinkTaskIds(next)
  }, [noteLinkTaskIds, tasks])

  const updateTask = (id: string, updater: (task: Task) => Task): void => {
    setTasks((current) =>
      current.map((task) => (task.id === id ? updater(task) : task))
    )
  }

  const startEditTask = (task: Task): void => {
    skipTitleBlur.current = false
    setEditingTaskId(task.id)
    setEditTitle(task.title)
  }

  const commitTaskTitle = (taskId: string): void => {
    const trimmed = editTitle.trim()
    if (trimmed) {
      updateTask(taskId, (task) => ({ ...task, title: trimmed }))
    }
    setEditingTaskId(null)
    setEditTitle('')
  }

  const cancelTaskTitle = (): void => {
    // The input is about to unmount; do not let blur save the cancelled text.
    skipTitleBlur.current = true
    setEditingTaskId(null)
    setEditTitle('')
  }

  const reorderTaskByTarget = (
    draggedId: string,
    targetId: string,
    after: boolean
  ): void => {
    setTasks((current) => {
      const from = current.findIndex((task) => task.id === draggedId)
      const to = current.findIndex((task) => task.id === targetId)
      if (from < 0 || to < 0 || from === to) return current
      const next = [...current]
      const [item] = next.splice(from, 1)
      let insert = next.findIndex((task) => task.id === targetId)
      if (after) insert += 1
      next.splice(insert, 0, item)
      if (next.every((task, index) => task.id === current[index].id)) {
        return current
      }
      return next
    })
  }

  const startSortDrag = (
    drag: SortDrag,
    event: ReactPointerEvent<HTMLButtonElement>
  ): void => {
    if (event.button !== 0) return
    event.preventDefault()
    event.stopPropagation()
    event.currentTarget.setPointerCapture(event.pointerId)
    setSortDrag(drag)
  }

  useEffect(() => {
    if (!sortDrag) return
    document.body.classList.add('sorting')
    const scrollArea = document.querySelector('.body')

    const onMove = (event: PointerEvent): void => {
      if (scrollArea) {
        const area = scrollArea.getBoundingClientRect()
        if (event.clientY < area.top + 28) scrollArea.scrollTop -= 10
        else if (event.clientY > area.bottom - 28) scrollArea.scrollTop += 10
      }

      const element = document.elementFromPoint(event.clientX, event.clientY)
      const targetEl = element?.closest<HTMLElement>('.task')
      const targetId = targetEl?.dataset.taskId
      if (!targetEl || !targetId || targetId === sortDrag.id) return
      const rect = targetEl.getBoundingClientRect()
      reorderTaskByTarget(
        sortDrag.id,
        targetId,
        event.clientY > rect.top + rect.height / 2
      )
    }

    const onUp = (): void => setSortDrag(null)
    window.addEventListener('pointermove', onMove)
    window.addEventListener('pointerup', onUp)
    window.addEventListener('pointercancel', onUp)
    return () => {
      document.body.classList.remove('sorting')
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerup', onUp)
      window.removeEventListener('pointercancel', onUp)
    }
  }, [sortDrag, tasks])

  const toggleTask = (task: Task): void => {
    const done = isDone(task)
    updateTask(task.id, (current) => {
      const next = { ...current, manual: done ? 0 : 100 }
      return {
        ...next,
        completedAt: isDone(next)
          ? (current.completedAt ?? new Date().toISOString())
          : null
      }
    })
  }

  const setManual = (taskId: string, value: number): void => {
    updateTask(taskId, (task) => {
      const manual = Math.max(0, Math.min(100, Math.round(value)))
      return {
        ...task,
        manual,
        completedAt:
          manual >= 100
            ? (task.completedAt ?? new Date().toISOString())
            : null
      }
    })
  }

  const setTaskDueParts = (
    taskId: string,
    date: string,
    time: string
  ): void => {
    updateTask(taskId, (task) => ({
      ...task,
      dueAt: fromDateAndTimeLocal(date, time)
    }))
  }

  const toggleOpen = (taskId: string): void => {
    setOpenIds((current) =>
      current.includes(taskId)
        ? current.filter((id) => id !== taskId)
        : [...current, taskId]
    )
  }

  const onBarPointerDown = (
    event: ReactPointerEvent<HTMLDivElement>,
    task: Task
  ): void => {
    if (multiSelect) return
    event.preventDefault()
    const rect = event.currentTarget.getBoundingClientRect()
    dragRef.current = { id: task.id, rect }
    event.currentTarget.setPointerCapture(event.pointerId)
    setManual(
      task.id,
      ((event.clientX - rect.left) / rect.width) * 100
    )
  }

  const onBarPointerMove = (
    event: ReactPointerEvent<HTMLDivElement>
  ): void => {
    const drag = dragRef.current
    if (!drag) return
    setManual(
      drag.id,
      ((event.clientX - drag.rect.left) / drag.rect.width) * 100
    )
  }

  const onBarPointerUp = (
    event: ReactPointerEvent<HTMLDivElement>
  ): void => {
    if (!dragRef.current) return
    dragRef.current = null
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId)
    }
  }

  const addTask = (event: FormEvent): void => {
    event.preventDefault()
    const trimmed = title.trim()
    if (!trimmed) return

    const weekly = weeklyDay !== null
    const dueAt = weekly
      ? weeklyDueIso(weeklyDay, now)
      : fromDateAndTimeLocal(customDueDate, customDueTime)

    setTasks((current) => [
      {
        id: uid(),
        title: trimmed,
        dueAt,
        daily,
        weeklyDay: weekly ? weeklyDay : null,
        manual: 0,
        completedAt: null,
        pinned: false
      },
      ...current
    ])
    setTitle('')
    setDaily(false)
    setWeeklyDay(null)
    setCustomDueDate('')
    setCustomDueTime('')
    addRef.current?.focus()
  }

  const requestDeleteTask = (task: Task): void => {
    setConfirmDelete({ kind: 'task', task })
  }

  const switchTab = (next: TabKey): void => {
    if (next === tab) return
    setTab(next)
    setMultiSelect(false)
    setSelectedIds([])
    setConfirmDelete(null)
    setSortDrag(null)
    // A plain visit to the notes tab must not inherit a task link from a
    // previous jump; only the task-detail entry sets one.
    if (next === 'notes') setNoteLinkTaskIds([])
    else setOpenNoteId(null)
  }

  const enterMulti = (): void => {
    setTab('tasks')
    setMultiSelect(true)
    setSelectedIds([])
    setOpenIds([])
    setEditingTaskId(null)
    setEditTitle('')
  }

  const exitMulti = (): void => {
    setMultiSelect(false)
    setSelectedIds([])
  }

  const toggleSelected = (taskId: string): void => {
    setSelectedIds((current) =>
      current.includes(taskId)
        ? current.filter((id) => id !== taskId)
        : [...current, taskId]
    )
  }

  const selectAll = (): void => {
    setSelectedIds(allSelected ? [] : tasks.map((task) => task.id))
  }

  /** Multi-select → merge the selected task ids into an existing note. */
  const linkSelectedToNote = (noteId: string): void => {
    if (selectedIds.length === 0) return
    const selected = [...selectedIds]
    const stamp = new Date().toISOString()
    setNotes((current) =>
      current.map((note) => {
        if (note.id !== noteId) return note
        const merged = [...note.taskIds]
        for (const id of selected) {
          if (!merged.includes(id)) merged.push(id)
        }
        return merged.length === note.taskIds.length
          ? note
          : { ...note, taskIds: merged, updatedAt: stamp }
      })
    )
    setLinkPanelOpen(false)
    setSelectedIds([])
  }

  /** Multi-select → start a new note with those tasks pre-linked. */
  const linkSelectedToNewNote = (): void => {
    if (selectedIds.length === 0) return
    setNoteLinkTaskIds([...selectedIds])
    setSelectedIds([])
    setMultiSelect(false)
    setLinkPanelOpen(false)
    setOpenNoteId(null)
    setNoteFilter({ kind: 'all' })
    setTab('notes')
  }

  const requestDeleteSelected = (): void => {
    if (selectedIds.length === 0) return
    setConfirmDelete({ kind: 'bulk', ids: [...selectedIds] })
  }

  /** task id → notes linked to it, used by the task-detail entry. */
  const notesByTask = useMemo(() => {
    const map = new Map<string, Note[]>()
    for (const note of notes) {
      for (const id of note.taskIds) {
        const list = map.get(id) ?? []
        list.push(note)
        map.set(id, list)
      }
    }
    return map
  }, [notes])

  /** Newest-first list for the multi-select "link to note" panel. */
  const notesSorted = useMemo(
    () =>
      [...notes].sort(
        (a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt)
      ),
    [notes]
  )

  const closeNoteEditor = (): void => {
    setOpenNoteId(null)
  }

  const openNote = (id: string): void => {
    setOpenNoteId(id)
  }

  /** Bottom quick-add: one line, Enter saves, empty input is a no-op. */
  const createNoteFromDraft = (): void => {
    const text = noteDraft.trim()
    if (!text) return
    const id = uid()
    const stamp = new Date().toISOString()
    const taskIds = [...noteLinkTaskIds]
    setNotes((current) => [
      { id, text, taskIds, createdAt: stamp, updatedAt: stamp },
      ...current
    ])
    setNoteDraft('')
    // The new note must be visible; a task filter could hide it.
    setNoteFilter({ kind: 'all' })
  }

  const updateNote = (
    id: string,
    patch: { text?: string; taskIds?: string[] }
  ): void => {
    const stamp = new Date().toISOString()
    setNotes((current) =>
      current.map((note) =>
        note.id === id ? { ...note, ...patch, updatedAt: stamp } : note
      )
    )
  }

  /**
   * v0.2 §3.2: deleting a task never deletes its notes — it only removes that
   * id from `taskIds`, and the note falls back to the "unlinked" group.
   * `updatedAt` is deliberately left alone: this is not a note edit.
   */
  const detachNotesFromTasks = (ids: Set<string>): void => {
    if (ids.size === 0) return
    setNotes((current) =>
      current.map((note) => {
        const nextIds = note.taskIds.filter((taskId) => !ids.has(taskId))
        return nextIds.length === note.taskIds.length
          ? note
          : { ...note, taskIds: nextIds }
      })
    )
  }

  const openTaskNotes = (taskId: string): void => {
    setTab('notes')
    setMultiSelect(false)
    setSelectedIds([])
    setConfirmDelete(null)
    setSortDrag(null)
    setOpenNoteId(null)
    // The index is flat now, so "jump to this task's notes" is a filter, and
    // the quick-add at the bottom is pre-linked to that task.
    setNoteFilter({ kind: 'task', taskId })
    setNoteLinkTaskIds([taskId])
  }

  const jumpToTask = (taskId: string): void => {
    setTab('tasks')
    setOpenNoteId(null)
    setOpenIds((current) =>
      current.includes(taskId) ? current : [...current, taskId]
    )
    window.setTimeout(() => {
      document
        .querySelector(`.task[data-task-id="${taskId}"]`)
        ?.scrollIntoView({ block: 'center', behavior: 'smooth' })
    }, 80)
  }

  const requestDeleteNote = (note: Note): void => {
    setConfirmDelete({ kind: 'note', note })
  }

  const requestDeleteArchived = (task: ArchivedTask): void => {
    setConfirmDelete({ kind: 'archived', task })
  }

  const requestDeleteAnnotation = (annotation: Annotation): void => {
    setConfirmDelete({ kind: 'annotation', annotation })
  }

  const addAnnotation = (date: string, text: string): void => {
    const value = text.trim()
    if (!value) return
    setAnnotations((current) => [
      ...current,
      { id: uid(), date, text: value, createdAt: new Date().toISOString() }
    ])
  }

  const updateAnnotation = (id: string, text: string): void => {
    const value = text.trim()
    if (!value) return
    setAnnotations((current) =>
      current.map((annotation) =>
        annotation.id === id ? { ...annotation, text: value } : annotation
      )
    )
  }

  const jumpToNote = (noteId: string): void => {
    setTab('notes')
    setOpenNoteId(noteId)
    setNoteFilter({ kind: 'all' })
    setNoteLinkTaskIds([])
  }

  /** Optimistic: the CSS var updates first, the disk write follows. */
  const changeSettings = (patch: Partial<Settings>): void => {
    setSettings((current) => ({ ...current, ...patch }))
    const api = window.mikuboard?.settings
    if (!api) return
    void api.save(patch).then(setSettings).catch((reason) => {
      console.error('[mikuboard] settings:save failed', reason)
    })
  }

  const pickOrb = async (): Promise<void> => {
    const api = window.mikuboard?.orb
    if (!api) return
    setOrbBusy(true)
    setOrbMessage(null)
    try {
      const result = await api.pick()
      if (result.ok) {
        setSettings(result.settings)
        const url = await api.get()
        setOrbUrl(url)
        setOrbMessage(null)
      } else if (result.reason === 'too-large') {
        setOrbMessage('图片超过 8MB，换一张小一点的。')
      } else if (result.reason === 'unsupported') {
        setOrbMessage('只支持 png / jpg / jpeg / webp 格式。')
      } else if (result.reason === 'failed') {
        setOrbMessage('读取图片失败，换一张试试。')
      }
    } catch (reason) {
      console.error('[mikuboard] orb:pick failed', reason)
      setOrbMessage('读取图片失败，换一张试试。')
    } finally {
      setOrbBusy(false)
    }
  }

  const resetOrb = async (): Promise<void> => {
    const api = window.mikuboard?.orb
    if (!api) return
    setOrbBusy(true)
    try {
      setSettings(await api.reset())
      setOrbMessage(null)
    } catch (reason) {
      console.error('[mikuboard] orb:reset failed', reason)
      setOrbMessage('恢复默认失败，请重试。')
    } finally {
      setOrbBusy(false)
    }
  }

  const performDelete = (): void => {
    const pending = confirmDelete
    if (!pending) return

    if (pending.kind === 'bulk') {
      const ids = new Set(pending.ids)
      setTasks((current) =>
        current.filter((item) => !ids.has(item.id))
      )
      detachNotesFromTasks(ids)
      setOpenIds((current) => current.filter((id) => !ids.has(id)))
      setSelectedIds([])
      setMultiSelect(false)
      if (editingTaskId && ids.has(editingTaskId)) {
        setEditingTaskId(null)
        setEditTitle('')
      }
    } else if (pending.kind === 'task') {
      setTasks((current) =>
        current.filter((item) => item.id !== pending.task.id)
      )
      detachNotesFromTasks(new Set([pending.task.id]))
      setOpenIds((current) =>
        current.filter((id) => id !== pending.task.id)
      )
      if (editingTaskId === pending.task.id) {
        setEditingTaskId(null)
        setEditTitle('')
      }
    } else if (pending.kind === 'archived') {
      setArchived((current) =>
        current.filter((task) => task.id !== pending.task.id)
      )
      detachNotesFromTasks(new Set([pending.task.id]))
    } else if (pending.kind === 'annotation') {
      setAnnotations((current) =>
        current.filter(
          (annotation) => annotation.id !== pending.annotation.id
        )
      )
    } else {
      const noteId = pending.note.id
      setNotes((current) => current.filter((note) => note.id !== noteId))
      if (openNoteId === noteId) closeNoteEditor()
    }

    setConfirmDelete(null)
  }

  return (
    <div className="panel-root">
      <div className="sheet">
        <div className="sheet-grid" aria-hidden="true" />
        <header className="head">
          <div className="head-mark" aria-hidden="true">
            <span>{settings.headerBadge}</span>
          </div>
          <div className="head-copy">
            <div className="wordmark">{settings.headerTitle}</div>
            <div className="head-sub">v0.2.0</div>
          </div>
          <div
            className="head-date"
            title={`${date.year}.${date.monthDay} ${date.weekday}`}
          >
            <strong>{date.monthDay}</strong>
            <span>
              {date.year} ·{' '}
              <b className="head-weekday">{date.weekday}</b>
            </span>
          </div>
          <button
            className="close"
            onClick={() => window.mikuboard?.closePanel()}
            aria-label="关闭面板"
            title="关闭"
          >
            ×
          </button>
        </header>

        {dataNotice && (
          <div className="data-notice" role="alert">
            <span className="data-notice-text">{dataNotice.message}</span>
            <button
              className="data-notice-close"
              type="button"
              aria-label="关闭提示"
              title="关闭提示"
              onClick={() => setDataNotice(null)}
            >
              ×
            </button>
          </div>
        )}

        <div className="body">
          {tab === 'tasks' && (
            <>
              {tasks.length > 0 && (
                <div className={`multi-bar ${multiSelect ? 'on' : ''}`}>
                  {multiSelect ? (
                    <>
                      <div className="multi-row">
                        <span className="multi-count">
                          已选 {selectedIds.length}
                        </span>
                        <button
                          className="multi-link"
                          type="button"
                          onClick={selectAll}
                        >
                          {allSelected ? '取消全选' : '全选'}
                        </button>
                        <button
                          className="multi-exit"
                          type="button"
                          onClick={exitMulti}
                        >
                          退出
                        </button>
                      </div>
                      <div className="multi-row">
                        <button
                          className="multi-note"
                          type="button"
                          disabled={selectedIds.length === 0}
                          onClick={() => setLinkPanelOpen(true)}
                        >
                          关联到笔记
                        </button>
                        <button
                          className="multi-delete"
                          type="button"
                          disabled={selectedIds.length === 0}
                          onClick={requestDeleteSelected}
                        >
                          <TrashIcon />
                          <span>删除</span>
                        </button>
                      </div>
                    </>
                  ) : (
                    <div className="multi-tools">
                      <button
                        className="multi-enter sort-due"
                        type="button"
                        onClick={() =>
                          setTasks((current) =>
                            [...current].sort((a, b) => {
                              const da = a.dueAt
                                ? Date.parse(a.dueAt)
                                : Number.POSITIVE_INFINITY
                              const db = b.dueAt
                                ? Date.parse(b.dueAt)
                                : Number.POSITIVE_INFINITY
                              return da - db
                            })
                          )
                        }
                      >
                        按截止时间排序
                      </button>
                      <button
                        className="multi-enter"
                        type="button"
                        onClick={enterMulti}
                      >
                        多选
                      </button>
                    </div>
                  )}
                </div>
              )}
              {orderedTasks.map((task) => {
            const progress = progressOf(task)
            const done = isDone(task)
            const open = openIds.includes(task.id)
            const overdue = isTaskOverdue(task, now)
            const dueText = formatTaskDue(task, now)
            const selected = selectedSet.has(task.id)
            const linkedNotes = notesByTask.get(task.id) ?? []
            const latestNote = linkedNotes.reduce<Note | null>(
              (latest, note) =>
                !latest ||
                Date.parse(note.updatedAt) >= Date.parse(latest.updatedAt)
                  ? note
                  : latest,
              null
            )
            const latestPreview = latestNote?.text.replace(/\s+/g, ' ').trim()
            return (
              <article
                className={`task ${done ? 'done' : ''} ${
                  overdue ? 'overdue' : ''
                } ${open ? 'open' : ''} ${selected ? 'selected' : ''}
                } ${multiSelect ? 'selecting' : ''} ${
                  sortDrag?.kind === 'task' && sortDrag.id === task.id
                    ? 'dragging'
                    : ''
                }`}
                key={task.id}
                data-task-id={task.id}
              >
                <div className="task-row">
                  <button
                    className={`check ${multiSelect ? 'selecting' : ''} ${
                      (multiSelect ? selected : done) ? 'checked' : ''
                    }`}
                    onClick={() =>
                      multiSelect ? toggleSelected(task.id) : toggleTask(task)
                    }
                    aria-label={
                      multiSelect
                        ? selected
                          ? `取消选择 ${task.title}`
                          : `选择 ${task.title}`
                        : done
                          ? `取消完成 ${task.title}`
                          : `完成 ${task.title}`
                    }
                  />
                  <div
                    className="task-main"
                    onClick={(event) => {
                      const target = event.target as HTMLElement
                      if (target.closest('input, button, .bar')) return
                      if (multiSelect) {
                        toggleSelected(task.id)
                        return
                      }
                      toggleOpen(task.id)
                    }}
                  >
                    <div className="task-top">
                      {editingTaskId === task.id ? (
                        <input
                          className="task-title-input"
                          value={editTitle}
                          autoFocus
                          aria-label="任务标题"
                          onChange={(event) => setEditTitle(event.target.value)}
                          onFocus={(event) => event.currentTarget.select()}
                          onBlur={() => {
                            if (skipTitleBlur.current) {
                              skipTitleBlur.current = false
                              return
                            }
                            commitTaskTitle(task.id)
                          }}
                          onKeyDown={(event) => {
                            if (event.key === 'Enter') {
                              event.preventDefault()
                              commitTaskTitle(task.id)
                            }
                            if (event.key === 'Escape') {
                              event.preventDefault()
                              event.stopPropagation()
                              cancelTaskTitle()
                            }
                          }}
                        />
                      ) : (
                        <h2>{task.title}</h2>
                      )}
                      <span className={`due ${overdue ? 'hot' : ''}`}>
                        {overdue ? '逾期 · ' : ''}
                        {dueText}
                      </span>
                    </div>
                    {(task.daily || task.weeklyDay !== null) && (
                      <div className="task-meta">
                        <span className="pill">
                          {task.daily
                            ? '每天'
                            : `每周${WEEKDAY_NAMES[task.weeklyDay as number]}`}
                        </span>
                      </div>
                    )}
                    <div className="bar-row">
                      <div
                        className="bar"
                        style={{ '--v': progress } as CSSProperties}
                        onPointerDown={(event) => onBarPointerDown(event, task)}
                        onPointerMove={onBarPointerMove}
                        onPointerUp={onBarPointerUp}
                        onPointerCancel={onBarPointerUp}
                        aria-label={`${task.title} 进度 ${progress}%`}
                      >
                        <span
                          className="fill"
                          style={{ width: `${progress}%` }}
                        />
                        <span className="ticks" />
                      </div>
                      <span className="pct" data-pct={progress}>
                        {progress}%
                      </span>
                    </div>
                  </div>
                  <DragHandle
                    label={`拖动排序任务：${task.title}`}
                    onPointerDown={(event) =>
                      startSortDrag({ kind: 'task', id: task.id }, event)
                    }
                  />
                  {done && <span className="ko">KO</span>}
                </div>

                {open && (
                    <div className="task-detail">
                      <div className="detail-row detail-when-row">
                        <DateTimeBox
                          className="detail-when"
                          date={toDateLocal(task.dueAt)}
                          time={toTimeLocal(task.dueAt)}
                          showLabel={false}
                          ariaPrefix={`${task.title} 的`}
                          onDateChange={(date) =>
                            setTaskDueParts(
                              task.id,
                              date,
                              date ? toTimeLocal(task.dueAt) : ''
                            )
                          }
                          onTimeChange={(time) =>
                            setTaskDueParts(
                              task.id,
                              toDateLocal(task.dueAt),
                              time
                            )
                          }
                        />
                        <RepeatField
                          choice={
                            task.daily
                              ? { kind: 'daily' }
                              : task.weeklyDay !== null
                                ? { kind: 'weekly', day: task.weeklyDay }
                                : { kind: 'none' }
                          }
                          onChange={(choice) =>
                            updateTask(task.id, (current) => ({
                              ...current,
                              daily: choice.kind === 'daily',
                              weeklyDay:
                                choice.kind === 'weekly' ? choice.day : null
                            }))
                          }
                        />
                        <div className="detail-actions">
                          <button
                            className="edit-task icon-only"
                            type="button"
                            title="编辑任务标题"
                            aria-label="编辑任务标题"
                            onClick={() => startEditTask(task)}
                          >
                            <EditIcon />
                          </button>
                          <button
                            className="delete-task icon-only"
                            type="button"
                            title="删除任务"
                            aria-label="删除任务"
                            onClick={() => requestDeleteTask(task)}
                          >
                            <TrashIcon />
                          </button>
                          <button
                            className={`pin-task icon-only ${
                              task.pinned ? 'on' : ''
                            }`}
                            type="button"
                            title={task.pinned ? '取消置顶' : '置顶'}
                            aria-label={
                              task.pinned ? '取消置顶任务' : '置顶任务'
                            }
                            aria-pressed={task.pinned}
                            onClick={() =>
                              updateTask(task.id, (current) => ({
                                ...current,
                                pinned: !current.pinned
                              }))
                            }
                          >
                            <PinIcon />
                          </button>
                        </div>
                      </div>
                      <div className="detail-row">
                        <span className="detail-label">笔记</span>
                        <button
                          className="note-entry"
                          type="button"
                          onClick={() => openTaskNotes(task.id)}
                          aria-label={
                            linkedNotes.length > 0
                              ? `查看 ${task.title} 关联的 ${linkedNotes.length} 篇笔记`
                              : `为 ${task.title} 新建一条笔记`
                          }
                        >
                          <span className="note-entry-count">
                            笔记 · {linkedNotes.length} 篇
                          </span>
                          {linkedNotes.length === 0 ? (
                            <span className="note-entry-preview">
                              · 点击新建
                            </span>
                          ) : (
                            latestPreview && (
                              <span className="note-entry-preview">
                                · {latestPreview}
                              </span>
                            )
                          )}
                        </button>
                      </div>
                    </div>
                )}
              </article>
            )
          })}

          {ready && tasks.length === 0 && (
            <div className="empty">
              <span className="empty-mark">01</span>
              <p>今天还没有任务。写一件，球会记住。</p>
            </div>
          )}
            </>
          )}

          {tab === 'notes' && (
            <NotesView
              notes={notes}
              tasks={tasks}
              archived={archived}
              ready={ready}
              openNoteId={openNoteId}
              filter={noteFilter}
              onFilterChange={setNoteFilter}
              onOpenNote={openNote}
              onCloseNote={closeNoteEditor}
              onUpdateNote={updateNote}
              onJumpToTask={jumpToTask}
              onRequestDelete={requestDeleteNote}
            />
          )}

          {tab === 'calendar' && (
            <CalendarView
              tasks={tasks}
              archived={archived}
              notes={notes}
              annotations={annotations}
              ready={ready}
              onAddAnnotation={addAnnotation}
              onUpdateAnnotation={updateAnnotation}
              onRequestDeleteAnnotation={requestDeleteAnnotation}
              onRequestDeleteTask={requestDeleteTask}
              onRequestDeleteArchived={requestDeleteArchived}
              onRequestDeleteNote={requestDeleteNote}
              onJumpToTask={jumpToTask}
              onJumpToNote={jumpToNote}
            />
          )}
          {tab === 'settings' && (
            <SettingsView
              settings={settings}
              orbUrl={orbUrl}
              orbBusy={orbBusy}
              orbMessage={orbMessage}
              onChange={changeSettings}
              onPickOrb={() => void pickOrb()}
              onResetOrb={() => void resetOrb()}
            />
          )}
        </div>

        {tab === 'tasks' && (
          <form className="add" onSubmit={addTask}>
          <div className="add-row">
            <input
              className="add-title"
              ref={addRef}
              value={title}
              onChange={(event) => setTitle(event.target.value)}
              placeholder="记一件事，回车保存"
              aria-label="新建任务"
            />
            <button
              className="add-submit"
              type="submit"
              aria-label="保存任务"
            >
              ⏎
            </button>
          </div>
          <div className="add-due">
            <DateTimeBox
              date={customDueDate}
              time={customDueTime}
              showLabel
              menuPlacement="up"
              onDateChange={(date) => {
                setCustomDueDate(date)
                if (!date) setCustomDueTime('')
              }}
              onTimeChange={setCustomDueTime}
            />
            <RepeatField
              choice={
                daily
                  ? { kind: 'daily' }
                  : weeklyDay !== null
                    ? { kind: 'weekly', day: weeklyDay }
                    : { kind: 'none' }
              }
              onChange={(choice) => {
                if (choice.kind === 'daily') {
                  setDaily(true)
                  setWeeklyDay(null)
                } else if (choice.kind === 'weekly') {
                  setDaily(false)
                  setWeeklyDay(choice.day)
                  setCustomDueDate(toDateLocal(weeklyDueIso(choice.day, now)))
                  setCustomDueTime('')
                } else {
                  setDaily(false)
                  setWeeklyDay(null)
                }
              }}
            />
          </div>
        </form>
        )}

        {tab === 'notes' && (
          <NoteQuickAdd
            value={noteDraft}
            linkTaskIds={noteLinkTaskIds}
            tasks={tasks}
            onChange={setNoteDraft}
            onSubmit={createNoteFromDraft}
            onRemoveLink={(taskId) =>
              setNoteLinkTaskIds((current) =>
                current.filter((id) => id !== taskId)
              )
            }
          />
        )}

        {linkPanelOpen && (
          <div
            className="link-backdrop"
            onClick={() => setLinkPanelOpen(false)}
          >
            <div
              className="link-card"
              role="dialog"
              aria-modal="true"
              aria-label="关联到笔记"
              onClick={(event) => event.stopPropagation()}
            >
              <div className="link-title">关联到笔记</div>
              <p className="link-hint">已选 {selectedIds.length} 个任务</p>
              <button
                className="link-new"
                type="button"
                onClick={linkSelectedToNewNote}
              >
                ＋ 新建笔记
              </button>
              <div className="link-list">
                {notesSorted.length === 0 ? (
                  <p className="link-empty">还没有笔记。</p>
                ) : (
                  notesSorted.map((note) => (
                    <button
                      className="link-item"
                      type="button"
                      key={note.id}
                      onClick={() => linkSelectedToNote(note.id)}
                    >
                      <span className="link-item-text">
                        {noteFirstLine(note)}
                      </span>
                      <span className="link-item-count">
                        {note.taskIds.length} 个任务
                      </span>
                    </button>
                  ))
                )}
              </div>
            </div>
          </div>
        )}

        <TabBar active={tab} onChange={switchTab} />

        {confirmDelete && (
          <div
            className="confirm-backdrop"
            onClick={() => setConfirmDelete(null)}
          >
            <div
              className="confirm-card"
              role="dialog"
              aria-modal="true"
              aria-labelledby="confirm-title"
              onClick={(event) => event.stopPropagation()}
            >
              <div className="confirm-title" id="confirm-title">
                {confirmDelete.kind === 'task'
                  ? `删除任务「${confirmDelete.task.title}」？`
                  : confirmDelete.kind === 'bulk'
                    ? `删除选中的 ${confirmDelete.ids.length} 个任务？`
                    : confirmDelete.kind === 'archived'
                      ? `删除归档任务「${confirmDelete.task.title}」？`
                      : confirmDelete.kind === 'annotation'
                        ? `删除标注「${annotationPreview(
                            confirmDelete.annotation
                          )}」？`
                        : `删除笔记「${notePreview(confirmDelete.note)}」？`}
              </div>
              <p className="confirm-text">
                {confirmDelete.kind === 'bulk'
                  ? '选中的任务会从当前列表删除，删除后不可恢复。'
                  : confirmDelete.kind === 'task'
                    ? '任务栏和日历里都会消失，删除后不可恢复。'
                    : confirmDelete.kind === 'archived'
                      ? '只删除这条归档记录，它不在任务栏里。'
                      : confirmDelete.kind === 'annotation'
                        ? '只删掉这一天的标注，不影响任务和笔记。'
                        : '笔记会从笔记栏和日历里消失，关联任务不受影响。'}
              </p>
              <div className="confirm-actions">
                <button
                  className="confirm-cancel"
                  type="button"
                  autoFocus
                  onClick={() => setConfirmDelete(null)}
                >
                  取消
                </button>
                <button
                  className="confirm-delete"
                  type="button"
                  onClick={performDelete}
                >
                  删除
                </button>
              </div>
            </div>
          </div>
        )}
        <div className="sheet-scan" aria-hidden="true" />
      </div>
    </div>
  )
}

export { App }
