import { useEffect, useMemo, useRef, useState } from 'react'

import type { ArchivedTask, Note, Task } from '../../shared/tasks'
import { TrashIcon } from './icons'

const pad = (value: number): string => String(value).padStart(2, '0')

/** `11.27 14:02`, with the year when it is not the current year. */
function formatStamp(
  iso: string | null | undefined,
  now = new Date()
): string {
  if (!iso) return '—'
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return '—'
  const monthDay = `${pad(date.getMonth() + 1)}.${pad(date.getDate())}`
  const time = `${pad(date.getHours())}:${pad(date.getMinutes())}`
  return date.getFullYear() === now.getFullYear()
    ? `${monthDay} ${time}`
    : `${date.getFullYear()}.${monthDay} ${time}`
}

function byUpdatedDesc(a: Note, b: Note): number {
  return Date.parse(b.updatedAt) - Date.parse(a.updatedAt)
}

function sameLocalDay(a: Date, b: Date): boolean {
  return (
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate()
  )
}

/**
 * v0.2 §3.2 timestamp format for note cards:
 *   never edited    11.26 13:23
 *   edited same day 11.26 13:23 → 15:40
 *   edited later    11.26 13:23 → 11.27 11:40
 */
function formatNoteStamp(note: Note, now = new Date()): string {
  const created = new Date(note.createdAt)
  if (Number.isNaN(created.getTime())) return '—'
  const createdText = formatStamp(note.createdAt, now)
  if (note.updatedAt === note.createdAt) return createdText
  const updated = new Date(note.updatedAt)
  if (Number.isNaN(updated.getTime())) return createdText
  const updatedText = sameLocalDay(created, updated)
    ? `${pad(updated.getHours())}:${pad(updated.getMinutes())}`
    : formatStamp(note.updatedAt, now)
  return `${createdText} → ${updatedText}`
}

export type NoteFilter =
  | { kind: 'all' }
  | { kind: 'unlinked' }
  | { kind: 'task'; taskId: string }

type Owner = { id: string; title: string; archived: boolean }

type NotesViewProps = {
  notes: Note[]
  tasks: Task[]
  archived: ArchivedTask[]
  ready: boolean
  openNoteId: string | null
  filter: NoteFilter
  onFilterChange: (filter: NoteFilter) => void
  onOpenNote: (id: string) => void
  onCloseNote: () => void
  onUpdateNote: (
    id: string,
    patch: { text?: string; taskIds?: string[] }
  ) => void
  onJumpToTask: (taskId: string) => void
  onRequestDelete: (note: Note) => void
}

function NoteCard({
  note,
  owners,
  tasks,
  editing,
  onEdit,
  onClose,
  onUpdate,
  onJumpToTask,
  onRequestDelete
}: {
  note: Note
  owners: Map<string, Owner>
  tasks: Task[]
  editing: boolean
  onEdit: () => void
  onClose: () => void
  onUpdate: (patch: { text?: string; taskIds?: string[] }) => void
  onJumpToTask: (taskId: string) => void
  onRequestDelete: () => void
}) {
  const [pickerOpen, setPickerOpen] = useState(false)
  const [draft, setDraft] = useState(note.text)
  const pickerRef = useRef<HTMLDivElement>(null)
  const textRef = useRef<HTMLTextAreaElement>(null)
  const skipBlurRef = useRef(false)

  useEffect(() => {
    if (!editing) return
    // Every new edit session starts with a clean cancel guard. Otherwise one
    // Escape leaves the next session's first blur silently discarded.
    skipBlurRef.current = false
    setDraft(note.text)
    const el = textRef.current
    if (!el) return
    el.focus()
    el.setSelectionRange(el.value.length, el.value.length)
    el.scrollIntoView({ block: 'nearest' })
  }, [editing, note.text])

  useEffect(() => {
    if (!pickerOpen) return
    const onDown = (event: MouseEvent): void => {
      if (pickerRef.current && !pickerRef.current.contains(event.target as Node)) {
        setPickerOpen(false)
      }
    }
    const onKey = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') setPickerOpen(false)
    }
    window.addEventListener('mousedown', onDown)
    window.addEventListener('keydown', onKey)
    return () => {
      window.removeEventListener('mousedown', onDown)
      window.removeEventListener('keydown', onKey)
    }
  }, [pickerOpen])

  const archivedLinks = note.taskIds
    .filter((id) => !tasks.some((task) => task.id === id))
    .map((id) => ({
      id,
      title: owners.get(id)?.title ?? '已删除的任务',
      archived: owners.get(id)?.archived ?? false
    }))

  const toggleLink = (taskId: string): void => {
    const next = note.taskIds.includes(taskId)
      ? note.taskIds.filter((id) => id !== taskId)
      : [...note.taskIds, taskId]
    onUpdate({ taskIds: next })
  }

  return (
    <article className={`note-card ${editing ? 'editing' : ''}`}>
      <div className="note-card-head">
        <span className="note-meta">{formatNoteStamp(note)}</span>
        <div className="note-links">
          {note.taskIds.length === 0 && (
            <span className="note-link-chip muted">未关联</span>
          )}
          {note.taskIds.map((id) => {
            const owner = owners.get(id)
            if (!owner) {
              return (
                <span className="note-link-chip muted" key={id}>
                  已删除的任务
                </span>
              )
            }
            if (owner.archived) {
              return (
                <span className="note-link-chip muted" key={id}>
                  {owner.title} · 已归档
                </span>
              )
            }
            return (
              <button
                className="note-link-chip"
                type="button"
                key={id}
                title={`跳到任务：${owner.title}`}
                onClick={() => onJumpToTask(owner.id)}
              >
                {owner.title}
              </button>
            )
          })}
        </div>
        <div className="note-actions">
          <button
            className={`note-link-toggle ${pickerOpen ? 'on' : ''}`}
            type="button"
            title="关联任务"
            aria-label="关联任务"
            aria-expanded={pickerOpen}
            onClick={() => setPickerOpen((value) => !value)}
          >
            +
          </button>
          <button
            className="note-delete mini icon-only"
            type="button"
            title="删除笔记"
            aria-label={`删除笔记 ${note.text.trim().slice(0, 12) || '（空笔记）'}`}
            onClick={onRequestDelete}
          >
            <TrashIcon />
          </button>
        </div>
      </div>

      {pickerOpen && (
        <div className="note-task-menu" ref={pickerRef}>
          {tasks.length === 0 && archivedLinks.length === 0 ? (
            <p className="note-link-empty">还没有任务可关联。</p>
          ) : (
            <>
              {tasks.map((task) => (
                <label
                  className={`note-task ${
                    note.taskIds.includes(task.id) ? 'on' : ''
                  }`}
                  key={task.id}
                >
                  <input
                    type="checkbox"
                    checked={note.taskIds.includes(task.id)}
                    onChange={() => toggleLink(task.id)}
                  />
                  <span>{task.title}</span>
                </label>
              ))}
              {archivedLinks.map((entry) => (
                <span className="note-task locked" key={entry.id}>
                  <input type="checkbox" checked readOnly />
                  <span>
                    {entry.title}
                    {entry.archived ? ' · 已归档' : ''}
                  </span>
                </span>
              ))}
            </>
          )}
        </div>
      )}

      {editing ? (
        <textarea
          className="note-inline"
          ref={textRef}
          value={draft}
          placeholder="写点什么…（失焦自动保存）"
          aria-label="笔记内容"
          onChange={(event) => setDraft(event.target.value)}
          onKeyDown={(event) => {
            if (event.nativeEvent.isComposing) return
            if (event.key !== 'Escape') return
            // Cancel the edit without writing it back, and without letting the
            // panel's Escape handler close the whole window.
            event.preventDefault()
            event.stopPropagation()
            skipBlurRef.current = true
            setDraft(note.text)
            onClose()
          }}
          onBlur={() => {
            if (skipBlurRef.current) {
              skipBlurRef.current = false
              return
            }
            if (draft !== note.text) onUpdate({ text: draft })
            onClose()
          }}
        />
      ) : (
        <button className="note-card-main" type="button" onClick={onEdit}>
          <span className={`note-text ${note.text.trim() ? '' : 'empty'}`}>
            {note.text.trim() ? note.text : '（空笔记）'}
          </span>
        </button>
      )}
    </article>
  )
}

type NoteQuickAddProps = {
  value: string
  linkTaskIds: string[]
  tasks: Task[]
  onChange: (value: string) => void
  onSubmit: () => void
  onRemoveLink: (taskId: string) => void
}

/**
 * Single-line "quick note" pinned above the tab bar, mirroring the task input.
 * It never autofocuses: entering the notes tab must not start a draft by
 * accident, only clicking the field does.
 */
export function NoteQuickAdd({
  value,
  linkTaskIds,
  tasks,
  onChange,
  onSubmit,
  onRemoveLink
}: NoteQuickAddProps) {
  return (
    <form
      className="add note-add"
      onSubmit={(event) => {
        event.preventDefault()
        onSubmit()
      }}
    >
      {linkTaskIds.length > 0 && (
        <div className="note-add-link">
          {linkTaskIds.map((taskId) => {
            const title =
              tasks.find((task) => task.id === taskId)?.title ?? '任务'
            return (
              <span className="note-add-link-chip" key={taskId}>
                关联：{title}
                <button
                  className="note-add-link-clear"
                  type="button"
                  onClick={() => onRemoveLink(taskId)}
                  aria-label={`取消关联 ${title}`}
                  title="取消关联"
                >
                  ×
                </button>
              </span>
            )
          })}
        </div>
      )}
      <div className="add-row">
        <input
          className="add-title"
          value={value}
          onChange={(event) => onChange(event.target.value)}
          placeholder="记一条笔记，回车保存"
          aria-label="新建笔记"
        />
        <button className="add-submit" type="submit" aria-label="保存笔记">
          ⏎
        </button>
      </div>
    </form>
  )
}

export function NotesView({
  notes,
  tasks,
  archived,
  ready,
  openNoteId,
  filter,
  onFilterChange,
  onOpenNote,
  onCloseNote,
  onUpdateNote,
  onJumpToTask,
  onRequestDelete
}: NotesViewProps) {
  // task id → title, including archived tasks (shown read-only on cards).
  const owners = useMemo(() => {
    const map = new Map<string, Owner>()
    for (const task of tasks) {
      map.set(task.id, { id: task.id, title: task.title, archived: false })
    }
    for (const task of archived) {
      if (!map.has(task.id)) {
        map.set(task.id, { id: task.id, title: task.title, archived: true })
      }
    }
    return map
  }, [archived, tasks])

  const filterTasks = useMemo(() => {
    const withNotes = new Set<string>()
    for (const item of notes) {
      for (const id of item.taskIds) withNotes.add(id)
    }
    return tasks.filter((task) => withNotes.has(task.id))
  }, [notes, tasks])

  const sorted = useMemo(() => [...notes].sort(byUpdatedDesc), [notes])
  const visible = useMemo(() => {
    if (filter.kind === 'all') return sorted
    if (filter.kind === 'unlinked') {
      return sorted.filter((item) => item.taskIds.length === 0)
    }
    return sorted.filter((item) => item.taskIds.includes(filter.taskId))
  }, [filter, sorted])

  return (
    <section className="notes-view">
      <div className="view-head">
        <div>
          <div className="view-kicker">NOTES</div>
          <h2 className="view-title">笔记</h2>
        </div>
      </div>

      <div className="note-filters" role="tablist" aria-label="笔记筛选">
        <button
          className={`note-filter ${filter.kind === 'all' ? 'on' : ''}`}
          type="button"
          role="tab"
          aria-selected={filter.kind === 'all'}
          onClick={() => onFilterChange({ kind: 'all' })}
        >
          全部
        </button>
        <button
          className={`note-filter ${filter.kind === 'unlinked' ? 'on' : ''}`}
          type="button"
          role="tab"
          aria-selected={filter.kind === 'unlinked'}
          onClick={() => onFilterChange({ kind: 'unlinked' })}
        >
          未关联
        </button>
        {filterTasks.map((task) => (
          <button
            className={`note-filter ${
              filter.kind === 'task' && filter.taskId === task.id ? 'on' : ''
            }`}
            type="button"
            role="tab"
            key={task.id}
            aria-selected={filter.kind === 'task' && filter.taskId === task.id}
            onClick={() => onFilterChange({ kind: 'task', taskId: task.id })}
          >
            {task.title}
          </button>
        ))}
      </div>

      {ready && notes.length === 0 && (
        <div className="view-empty">
          <span className="view-empty-mark">◇</span>
          <p>还没有笔记。写一篇，挂在任务上，或当作日记。</p>
        </div>
      )}

      {notes.length > 0 && visible.length === 0 && (
        <div className="view-empty">
          <span className="view-empty-mark">◇</span>
          <p>这个筛选下还没有笔记。</p>
        </div>
      )}

      {visible.map((item) => (
        <NoteCard
          key={item.id}
          note={item}
          owners={owners}
          tasks={tasks}
          editing={openNoteId === item.id}
          onEdit={() => onOpenNote(item.id)}
          onClose={onCloseNote}
          onUpdate={(patch) => onUpdateNote(item.id, patch)}
          onJumpToTask={onJumpToTask}
          onRequestDelete={() => onRequestDelete(item)}
        />
      ))}
    </section>
  )
}
