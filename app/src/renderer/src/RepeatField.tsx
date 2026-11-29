import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'

/** 0=Sunday..6=Saturday, matching Date.getDay(). */
export const WEEKDAY_NAMES = ['日', '一', '二', '三', '四', '五', '六']

export type RepeatChoice =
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

/** Gap between the trigger and the menu, in px. */
const GAP = 5
/** Keeps the menu off the window edge. */
const EDGE = 8

/**
 * The whole bordered field is one button; the menu has no native select
 * arrow, so the "重复" label and value stay inside the same click target.
 *
 * The menu is rendered in a portal with fixed positioning: the task list is a
 * scroll container, and an absolutely positioned menu inside a task card was
 * clipped by it once the card sat near the top of the list.
 */
export function RepeatField({
  choice,
  onChange
}: {
  choice: RepeatChoice
  onChange: (choice: RepeatChoice) => void
}) {
  const [open, setOpen] = useState(false)
  const [pos, setPos] = useState<{ left: number; top: number } | null>(null)
  const fieldRef = useRef<HTMLDivElement>(null)
  const buttonRef = useRef<HTMLButtonElement>(null)
  const menuRef = useRef<HTMLDivElement>(null)

  // Position after the menu has been measured, preferring the space above the
  // trigger and flipping below when there is not enough room.
  useLayoutEffect(() => {
    if (!open) {
      setPos(null)
      return
    }
    const button = buttonRef.current?.getBoundingClientRect()
    const menu = menuRef.current?.getBoundingClientRect()
    if (!button) return
    const width = menu?.width ?? 170
    const height = menu?.height ?? 170
    // Stay inside the scrolling list's box when possible, so the menu never
    // covers the header; fall back to the window when the field is outside it.
    const list = fieldRef.current?.closest('.body')?.getBoundingClientRect()
    const top = Math.max(EDGE, Math.round(list?.top ?? EDGE))
    const bottom = Math.min(
      window.innerHeight - EDGE,
      Math.round(list?.bottom ?? window.innerHeight - EDGE)
    )
    const left = Math.max(
      EDGE,
      Math.min(button.left, window.innerWidth - width - EDGE)
    )
    let y = button.top - GAP - height
    if (y < top) y = button.bottom + GAP
    y = Math.max(top, Math.min(y, bottom - height))
    setPos({ left, top: y })
  }, [open])

  useEffect(() => {
    if (!open) return
    const onDown = (event: MouseEvent): void => {
      const target = event.target as Node
      if (
        fieldRef.current?.contains(target) ||
        menuRef.current?.contains(target)
      ) {
        return
      }
      setOpen(false)
    }
    const onKey = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') setOpen(false)
    }
    // The list scrolls; a fixed menu would otherwise float away from its field.
    const onScroll = (): void => setOpen(false)
    window.addEventListener('mousedown', onDown)
    window.addEventListener('keydown', onKey)
    window.addEventListener('scroll', onScroll, true)
    window.addEventListener('resize', onScroll)
    return () => {
      window.removeEventListener('mousedown', onDown)
      window.removeEventListener('keydown', onKey)
      window.removeEventListener('scroll', onScroll, true)
      window.removeEventListener('resize', onScroll)
    }
  }, [open])

  return (
    <div className="repeat-field" ref={fieldRef}>
      <button
        className="repeat-field-btn"
        type="button"
        ref={buttonRef}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={`重复：${repeatLabel(choice)}`}
        onClick={() => setOpen((value) => !value)}
      >
        <span className="repeat-field-label">重复</span>
        <span className="repeat-field-value">{repeatLabel(choice)}</span>
      </button>
      {open &&
        createPortal(
          <div
            className="repeat-menu is-portal"
            role="listbox"
            aria-label="重复方式"
            ref={menuRef}
            style={
              pos
                ? { left: pos.left, top: pos.top }
                : { left: -9999, top: -9999 }
            }
          >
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
          </div>,
          document.body
        )}
    </div>
  )
}
