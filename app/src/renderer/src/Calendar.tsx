import { useEffect, useRef, useState } from 'react'

import { localDateKey } from '../../shared/tasks'

const WEEKDAYS = ['一', '二', '三', '四', '五', '六', '日']

const pad = (value: number): string => String(value).padStart(2, '0')

export function monthLabel(date: Date): string {
  return `${date.getFullYear()} / ${pad(date.getMonth() + 1)}`
}

export function monthStart(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth(), 1)
}

export function shiftMonth(date: Date, delta: number): Date {
  return new Date(date.getFullYear(), date.getMonth() + delta, 1)
}

export function shiftYear(date: Date, delta: number): Date {
  return new Date(date.getFullYear() + delta, date.getMonth(), 1)
}

type MonthCalendarProps = {
  month: Date
  onMonthChange: (next: Date) => void
  /** Days with at least one annotation, as local `YYYY-MM-DD` keys. */
  marked: Set<string>
  /** Days with a task completed, as local `YYYY-MM-DD` keys. */
  completed: Set<string>
  /** Days with an unfinished task due, as local `YYYY-MM-DD` keys. */
  incomplete: Set<string>
  /** Days where a note's linked task lands, as local `YYYY-MM-DD` keys. */
  noted: Set<string>
  selected: string | null
  onSelect: (key: string) => void
}

export function MonthCalendar({
  month,
  onMonthChange,
  marked,
  completed,
  incomplete,
  noted,
  selected,
  onSelect
}: MonthCalendarProps) {
  const todayKey = localDateKey(new Date())
  const [pickerOpen, setPickerOpen] = useState(false)
  const [pickerYear, setPickerYear] = useState(month.getFullYear())
  const pickerRef = useRef<HTMLDivElement>(null)
  const year = month.getFullYear()
  const monthIndex = month.getMonth()
  const firstOffset = (new Date(year, monthIndex, 1).getDay() + 6) % 7
  const daysInMonth = new Date(year, monthIndex + 1, 0).getDate()
  const cells: Array<{
    key: string
    day: number
    annotation: boolean
    completed: boolean
    unfinished: boolean
    note: boolean
  } | null> = []
  for (let index = 0; index < 42; index += 1) {
    const day = index - firstOffset + 1
    if (day < 1 || day > daysInMonth) {
      cells.push(null)
      continue
    }
    const key = `${year}-${pad(monthIndex + 1)}-${pad(day)}`
    cells.push({
      key,
      day,
      annotation: marked.has(key),
      completed: completed.has(key),
      unfinished: incomplete.has(key),
      note: noted.has(key)
    })
  }

  useEffect(() => {
    if (!pickerOpen) return
    setPickerYear(year)
    const onDown = (event: MouseEvent): void => {
      const target = event.target as HTMLElement
      if (pickerRef.current?.contains(target) || target.closest('.cal-month')) {
        return
      }
      setPickerOpen(false)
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
  }, [pickerOpen, year])

  const goToday = (): void => {
    const today = new Date()
    onMonthChange(monthStart(today))
    onSelect(localDateKey(today))
    setPickerOpen(false)
  }

  const pickMonth = (index: number): void => {
    onMonthChange(new Date(pickerYear, index, 1))
    setPickerOpen(false)
  }

  return (
    <section className="calendar" aria-label="月历">
      <div className="cal-head">
        <button
          className="cal-nav cal-year"
          type="button"
          aria-label="上一年"
          title="上一年"
          onClick={() => onMonthChange(shiftYear(month, -1))}
        >
          «
        </button>
        <button
          className="cal-nav"
          type="button"
          aria-label="上个月"
          title="上个月"
          onClick={() => onMonthChange(shiftMonth(month, -1))}
        >
          ‹
        </button>
        <button
          className={`cal-month ${pickerOpen ? 'open' : ''}`}
          type="button"
          aria-label="选择年月"
          aria-expanded={pickerOpen}
          onClick={() => {
            setPickerYear(year)
            setPickerOpen((current) => !current)
          }}
        >
          {monthLabel(month)}
        </button>
        <button
          className="cal-nav"
          type="button"
          aria-label="下个月"
          title="下个月"
          onClick={() => onMonthChange(shiftMonth(month, 1))}
        >
          ›
        </button>
        <button
          className="cal-nav cal-year"
          type="button"
          aria-label="下一年"
          title="下一年"
          onClick={() => onMonthChange(shiftYear(month, 1))}
        >
          »
        </button>
      </div>
      {pickerOpen && (
        <div className="cal-month-picker" ref={pickerRef} role="dialog" aria-label="选择年月">
          <div className="cal-picker-head">
            <button
              className="cal-nav cal-year"
              type="button"
              aria-label="上一年"
              onClick={() => setPickerYear((current) => current - 1)}
            >
              «
            </button>
            <strong>{pickerYear}</strong>
            <button
              className="cal-nav cal-year"
              type="button"
              aria-label="下一年"
              onClick={() => setPickerYear((current) => current + 1)}
            >
              »
            </button>
          </div>
          <div className="cal-month-grid">
            {Array.from({ length: 12 }, (_, index) => (
              <button
                className={`cal-month-choice ${
                  pickerYear === year && index === monthIndex ? 'on' : ''
                }`}
                type="button"
                key={index}
                onClick={() => pickMonth(index)}
              >
                {index + 1}月
              </button>
            ))}
          </div>
          <div className="cal-picker-foot">
            <button className="date-link" type="button" onClick={goToday}>
              回到今天
            </button>
          </div>
        </div>
      )}
      <div className="cal-weekdays" aria-hidden="true">
        {WEEKDAYS.map((label) => (
          <span key={label}>{label}</span>
        ))}
      </div>
      <div className="cal-grid">
        {cells.map((cell, index) =>
          cell ? (
            <button
              className={`cal-day ${
                cell.annotation ||
                cell.completed ||
                cell.unfinished ||
                cell.note
                  ? 'has-marks'
                  : ''
              } ${cell.key === selected ? 'selected' : ''} ${
                cell.key === todayKey ? 'today' : ''
              }`}
              key={cell.key}
              data-date={cell.key}
              type="button"
              onClick={() => onSelect(cell.key)}
              aria-label={`${cell.key}${cell.annotation ? '，有标注' : ''}${
                cell.completed ? '，有已完成任务' : ''
              }${cell.unfinished ? '，有未完成任务' : ''}${
                cell.note ? '，有笔记' : ''
              }`}
            >
              <span>{cell.day}</span>
              {(cell.annotation ||
                cell.completed ||
                cell.unfinished ||
                cell.note) && (
                <span className="cal-marks" aria-hidden="true">
                  {cell.annotation && (
                    <span className="cal-mark cal-mark-annotation" />
                  )}
                  {cell.completed && (
                    <span className="cal-mark cal-mark-completed" />
                  )}
                  {cell.unfinished && (
                    <span className="cal-mark cal-mark-incomplete" />
                  )}
                  {cell.note && <span className="cal-mark cal-mark-note" />}
                </span>
              )}
            </button>
          ) : (
            <span className="cal-blank" key={`blank-${index}`} />
          )
        )}
      </div>
    </section>
  )
}
