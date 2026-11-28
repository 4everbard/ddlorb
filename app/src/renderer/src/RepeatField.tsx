import { useEffect, useRef, useState } from 'react'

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

/**
 * The whole bordered field is one button; the menu has no native select
 * arrow, so the "重复" label and value stay inside the same click target.
 */
export function RepeatField({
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
