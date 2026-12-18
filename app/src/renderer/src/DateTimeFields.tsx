import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'

const pad2 = (value: number): string => String(value).padStart(2, '0')

function parseDate(value: string): Date | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value)
  if (!match) return null
  const date = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]))
  return Number.isNaN(date.getTime()) ? null : date
}

function toDateValue(date: Date): string {
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`
}

const WEEKDAYS = ['一', '二', '三', '四', '五', '六', '日']

function CalendarGlyph() {
  return (
    <svg className="add-field-icon" viewBox="0 0 16 16" fill="none" aria-hidden="true">
      <rect x="2.5" y="3.5" width="11" height="10" rx="1.5" stroke="currentColor" strokeWidth="1.2" />
      <path d="M2.5 6.5h11M5.5 2v3M10.5 2v3" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" />
    </svg>
  )
}

function ClockGlyph() {
  return (
    <svg className="add-field-icon" viewBox="0 0 16 16" fill="none" aria-hidden="true">
      <circle cx="8" cy="8" r="5.5" stroke="currentColor" strokeWidth="1.2" />
      <path d="M8 4.8V8l2.2 1.4" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}

function DateField({
  value,
  onChange,
  showLabel,
  ariaPrefix,
  placement
}: {
  value: string
  onChange: (value: string) => void
  showLabel: boolean
  ariaPrefix: string
  placement: 'up' | 'down'
}) {
  const [open, setOpen] = useState(false)
  const [viewMonth, setViewMonth] = useState(() => {
    const date = parseDate(value) ?? new Date()
    return new Date(date.getFullYear(), date.getMonth(), 1)
  })
  const rootRef = useRef<HTMLSpanElement>(null)
  const menuRef = useRef<HTMLDivElement>(null)
  const [menuPos, setMenuPos] = useState<{ left: number; top: number } | null>(
    null
  )

  // Flip above/below and clamp to the viewport after the menu has been measured.
  // The task detail sits near the bottom of the panel, where a menu that always
  // opens downward gets clipped by the window and cannot even be scrolled to.
  useLayoutEffect(() => {
    if (!open) {
      setMenuPos(null)
      return
    }
    const root = rootRef.current
    const menu = menuRef.current
    if (!root || !menu) return
    const rect = root.getBoundingClientRect()
    const width = menu.offsetWidth || 236
    const height = menu.offsetHeight || 250
    const pad = 6
    const gap = 7
    const left = Math.max(pad, Math.min(rect.left, window.innerWidth - width - pad))
    let top =
      placement === 'up' ? rect.top - gap - height : rect.bottom + gap
    if (placement === 'up' && top < pad) {
      const below = rect.bottom + gap
      if (below + height <= window.innerHeight - pad) top = below
    }
    if (placement === 'down' && top + height > window.innerHeight - pad) {
      const above = rect.top - gap - height
      if (above >= pad) top = above
    }
    top = Math.max(pad, Math.min(top, window.innerHeight - height - pad))
    setMenuPos({ left, top })
  }, [open, placement, value, viewMonth])

  useEffect(() => {
    if (!open) return
    const parsed = parseDate(value) ?? new Date()
    setViewMonth(new Date(parsed.getFullYear(), parsed.getMonth(), 1))
    const onDown = (event: MouseEvent): void => {
      const target = event.target as Node
      if (rootRef.current?.contains(target) || menuRef.current?.contains(target)) return
      setOpen(false)
    }
    const onScroll = (event: Event): void => {
      if (menuRef.current?.contains(event.target as Node)) return
      setOpen(false)
    }
    const onResize = (): void => setOpen(false)
    // The calendar cells live in a portal, so their Escape keydown does not
    // bubble through the trigger. Close the menu from the window as well; the
    // panel's own Escape handler steps aside while this menu is open.
    const onKey = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') setOpen(false)
    }
    window.addEventListener('mousedown', onDown)
    window.addEventListener('scroll', onScroll, true)
    window.addEventListener('resize', onResize)
    window.addEventListener('keydown', onKey)
    return () => {
      window.removeEventListener('mousedown', onDown)
      window.removeEventListener('scroll', onScroll, true)
      window.removeEventListener('resize', onResize)
      window.removeEventListener('keydown', onKey)
    }
  }, [open, value])

  const today = new Date()
  const todayValue = toDateValue(today)
  const first = new Date(viewMonth.getFullYear(), viewMonth.getMonth(), 1)
  const offset = (first.getDay() + 6) % 7
  const start = new Date(first)
  start.setDate(first.getDate() - offset)
  const cells = Array.from({ length: 42 }, (_, index) => {
    const date = new Date(start)
    date.setDate(start.getDate() + index)
    return date
  })

  const pick = (date: Date): void => {
    onChange(toDateValue(date))
    setOpen(false)
  }

  return (
    <span
      ref={rootRef}
      className={`quick-when-date ${open ? 'open' : ''}`}
      role="button"
      tabIndex={0}
      aria-label={`${ariaPrefix}截止日期`}
      aria-expanded={open}
      onMouseDown={(event) => {
        if (!(event.target as HTMLElement).closest('.date-menu')) event.preventDefault()
      }}
      onClick={(event) => {
        if ((event.target as HTMLElement).closest('.date-menu')) return
        setOpen((current) => !current)
      }}
      onKeyDown={(event) => {
        if (event.target !== event.currentTarget) return
        if (event.key === 'Escape') setOpen(false)
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault()
          setOpen((current) => !current)
        }
      }}
    >
      {showLabel && <span className="add-due-label">截止</span>}
      <CalendarGlyph />
      <span className={`due-value ${value ? '' : 'placeholder'}`}>
        {value ? value.replaceAll('-', '/') : '年 / 月 / 日'}
      </span>

      {open && rootRef.current && createPortal(
        <div
          ref={menuRef}
          className="date-menu"
          role="dialog"
          aria-label="选择日期"
          style={
            menuPos
              ? { position: 'fixed', left: menuPos.left, top: menuPos.top }
              : {
                  position: 'fixed',
                  left: -9999,
                  top: -9999,
                  visibility: 'hidden'
                }
          }
        >
          <div className="date-menu-head">
            <span className="date-menu-title">
              {viewMonth.getFullYear()}年{viewMonth.getMonth() + 1}月
            </span>
            <div className="date-menu-nav">
              <button
                type="button"
                aria-label="上个月"
                onClick={() => setViewMonth(new Date(viewMonth.getFullYear(), viewMonth.getMonth() - 1, 1))}
              >
                ‹
              </button>
              <button
                type="button"
                aria-label="下个月"
                onClick={() => setViewMonth(new Date(viewMonth.getFullYear(), viewMonth.getMonth() + 1, 1))}
              >
                ›
              </button>
            </div>
          </div>
          <div className="date-week">
            {WEEKDAYS.map((day) => (
              <span key={day}>{day}</span>
            ))}
          </div>
          <div className="date-grid">
            {cells.map((date) => {
              const valueKey = toDateValue(date)
              const otherMonth = date.getMonth() !== viewMonth.getMonth()
              return (
                <button
                  type="button"
                  key={valueKey}
                  data-date={valueKey}
                  className={[
                    'date-day',
                    otherMonth ? 'other' : '',
                    valueKey === value ? 'on' : '',
                    valueKey === todayValue ? 'today' : ''
                  ]
                    .filter(Boolean)
                    .join(' ')}
                  onClick={() => pick(date)}
                >
                  {date.getDate()}
                </button>
              )
            })}
          </div>
          <div className="date-menu-foot">
            <button type="button" className="date-link" onClick={() => { onChange(''); setOpen(false) }}>
              清除
            </button>
            <button type="button" className="date-link" onClick={() => pick(today)}>
              今天
            </button>
          </div>
        </div>,
        document.body
      )}
    </span>
  )
}

function TimeField({
  value,
  onChange,
  disabled,
  ariaPrefix,
  placement
}: {
  value: string
  onChange: (value: string) => void
  disabled: boolean
  ariaPrefix: string
  placement: 'up' | 'down'
}) {
  const [open, setOpen] = useState(false)
  const rootRef = useRef<HTMLSpanElement>(null)
  const menuRef = useRef<HTMLDivElement>(null)
  const hourRef = useRef<HTMLDivElement>(null)
  const minuteRef = useRef<HTMLDivElement>(null)
  const [menuPos, setMenuPos] = useState<{ left: number; top: number } | null>(
    null
  )
  const hour = value ? value.slice(0, 2) : '00'
  const minute = value ? value.slice(3, 5) : '00'

  useLayoutEffect(() => {
    if (!open) {
      setMenuPos(null)
      return
    }
    const root = rootRef.current
    const menu = menuRef.current
    if (!root || !menu) return
    const rect = root.getBoundingClientRect()
    const width = menu.offsetWidth || 158
    const height = menu.offsetHeight || 200
    const pad = 6
    const gap = 7
    const left = Math.max(
      pad,
      Math.min(rect.right - width, window.innerWidth - width - pad)
    )
    let top =
      placement === 'up' ? rect.top - gap - height : rect.bottom + gap
    if (placement === 'up' && top < pad) {
      const below = rect.bottom + gap
      if (below + height <= window.innerHeight - pad) top = below
    }
    if (placement === 'down' && top + height > window.innerHeight - pad) {
      const above = rect.top - gap - height
      if (above >= pad) top = above
    }
    top = Math.max(pad, Math.min(top, window.innerHeight - height - pad))
    setMenuPos({ left, top })
  }, [open, placement])

  useEffect(() => {
    if (!open) return
    for (const column of [hourRef.current, minuteRef.current]) {
      const selected = column?.querySelector<HTMLButtonElement>('.on')
      if (column && selected) column.scrollTop = selected.offsetTop - column.clientHeight / 2
    }
    const onDown = (event: MouseEvent): void => {
      const target = event.target as Node
      if (rootRef.current?.contains(target) || menuRef.current?.contains(target)) return
      setOpen(false)
    }
    const onScroll = (event: Event): void => {
      if (menuRef.current?.contains(event.target as Node)) return
      setOpen(false)
    }
    const onResize = (): void => setOpen(false)
    const onKey = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') setOpen(false)
    }
    window.addEventListener('mousedown', onDown)
    window.addEventListener('scroll', onScroll, true)
    window.addEventListener('resize', onResize)
    window.addEventListener('keydown', onKey)
    return () => {
      window.removeEventListener('mousedown', onDown)
      window.removeEventListener('scroll', onScroll, true)
      window.removeEventListener('resize', onResize)
      window.removeEventListener('keydown', onKey)
    }
  }, [open])

  const hours = useMemo(() => Array.from({ length: 24 }, (_, index) => pad2(index)), [])
  const minutes = useMemo(() => Array.from({ length: 60 }, (_, index) => pad2(index)), [])

  return (
    <span
      ref={rootRef}
      className={`quick-when-time ${open ? 'open' : ''} ${disabled ? 'disabled' : ''}`}
      role="button"
      tabIndex={disabled ? -1 : 0}
      aria-label={`${ariaPrefix}截止时间`}
      aria-expanded={open}
      aria-disabled={disabled}
      onMouseDown={(event) => {
        if (!(event.target as HTMLElement).closest('.time-menu, .add-time-clear')) {
          event.preventDefault()
        }
      }}
      onClick={(event) => {
        if ((event.target as HTMLElement).closest('.time-menu, .add-time-clear')) return
        if (disabled) return
        setOpen((current) => !current)
      }}
      onKeyDown={(event) => {
        if (event.target !== event.currentTarget) return
        if (event.key === 'Escape') setOpen(false)
        if ((event.key === 'Enter' || event.key === ' ') && !disabled) {
          event.preventDefault()
          setOpen((current) => !current)
        }
      }}
    >
      <ClockGlyph />
      <span className={`due-value ${value ? '' : 'placeholder'}`}>
        {value || '--:--'}
      </span>
      {value && (
        <button
          className="add-time-clear"
          type="button"
          title="不设具体时间"
          aria-label="不设具体时间"
          onClick={() => onChange('')}
        >
          ×
        </button>
      )}

      {open && !disabled && rootRef.current && createPortal(
        <div
          ref={menuRef}
          className="time-menu"
          role="dialog"
          aria-label="选择时间"
          style={
            menuPos
              ? { position: 'fixed', left: menuPos.left, top: menuPos.top }
              : {
                  position: 'fixed',
                  left: -9999,
                  top: -9999,
                  visibility: 'hidden'
                }
          }
        >
          <div className="time-menu-head">
            <span>时</span>
            <span>分</span>
          </div>
          <div className="time-menu-cols">
            <div className="time-col" ref={hourRef}>
              {hours.map((item) => (
                <button
                  type="button"
                  key={item}
                  className={item === hour ? 'on' : ''}
                  onClick={() => onChange(`${item}:${minute}`)}
                >
                  {item}
                </button>
              ))}
            </div>
            <div className="time-col" ref={minuteRef}>
              {minutes.map((item) => (
                <button
                  type="button"
                  key={item}
                  className={item === minute ? 'on' : ''}
                  onClick={() => {
                    onChange(`${hour}:${item}`)
                    setOpen(false)
                  }}
                >
                  {item}
                </button>
              ))}
            </div>
          </div>
          <div className="time-menu-foot">
            <button type="button" className="date-link" onClick={() => { onChange(''); setOpen(false) }}>
              清除
            </button>
          </div>
        </div>,
        document.body
      )}
    </span>
  )
}

export function DateTimeBox({
  date,
  time,
  onDateChange,
  onTimeChange,
  showLabel = false,
  className = '',
  ariaPrefix = '',
  menuPlacement = 'down'
}: {
  date: string
  time: string
  onDateChange: (value: string) => void
  onTimeChange: (value: string) => void
  showLabel?: boolean
  className?: string
  ariaPrefix?: string
  menuPlacement?: 'up' | 'down'
}) {
  return (
    <span className={`quick-when ${className}`}>
      <DateField
        value={date}
        onChange={onDateChange}
        showLabel={showLabel}
        ariaPrefix={ariaPrefix}
        placement={menuPlacement}
      />
      <span className="quick-when-divider" aria-hidden="true" />
      <TimeField
        value={time}
        onChange={onTimeChange}
        disabled={!date}
        ariaPrefix={ariaPrefix}
        placement={menuPlacement}
      />
    </span>
  )
}
