import assert from 'node:assert/strict'
import { createRequire } from 'node:module'

const require = createRequire(import.meta.url)
const {
  averageProgress,
  createEmptyBoard,
  endOfDayIso,
  formatDueAt,
  isDateOnlyDue,
  localDateKey,
  normalizeBoardSections,
  progressOf,
  remainingCount,
  rollDailyTask,
  rollWeeklyTask,
  shouldArchive,
  weeklyDueIso
} = require('../.tmp/store-test/shared/tasks.js')

/** 2026-11-28 is a Saturday. Build every fixture from local components so the
 *  suite does not depend on the machine's timezone. */
const NOW = new Date(2026, 10, 28, 12, 0, 0, 0)
const SATURDAY = 6

const task = (patch) => ({
  id: 't1',
  title: 'task',
  dueAt: null,
  daily: false,
  weeklyDay: null,
  manual: 0,
  completedAt: null,
  pinned: false,
  ...patch
})

const local = (y, m, d, h = 12, min = 0) => new Date(y, m - 1, d, h, min, 0, 0)

// 1. Date keys are local, not UTC.
assert.equal(localDateKey(local(2026, 11, 28)), '2026-11-28')
assert.equal(localDateKey(local(2026, 1, 1, 0, 5)), '2026-01-01')
// 23:59 on the 28th is still the 28th, even though it is the 15:59Z in UTC.
assert.equal(localDateKey(endOfDayIso(0, NOW)), '2026-11-28')
assert.equal(localDateKey(endOfDayIso(1, NOW)), '2026-11-29')
assert.equal(localDateKey(endOfDayIso(-1, NOW)), '2026-11-27')

// 2. A deadline without an explicit time is stored as the end of that day.
const dateOnly = endOfDayIso(0, NOW)
assert.equal(isDateOnlyDue(dateOnly), true)
assert.equal(isDateOnlyDue(local(2026, 11, 28, 18, 0).toISOString()), false)
assert.equal(isDateOnlyDue(null), false)

// 3. Human labels: today / tomorrow / yesterday carry no date, and a date-only
//    deadline never shows a time.
assert.equal(formatDueAt(dateOnly, NOW), '今天')
assert.equal(formatDueAt(local(2026, 11, 28, 18, 0).toISOString(), NOW), '今天 18:00')
assert.equal(formatDueAt(endOfDayIso(1, NOW), NOW), '明天')
assert.equal(formatDueAt(endOfDayIso(-1, NOW), NOW), '昨天')
assert.equal(formatDueAt(endOfDayIso(7, NOW), NOW), '12.05')
assert.equal(formatDueAt(endOfDayIso(60, NOW), NOW), '2027.01.27')
assert.equal(formatDueAt(null, NOW), '无截止')

// 4. Archive boundary: a KO task leaves the list only after its completion day
//    has fully ended, and recurring tasks never archive.
assert.equal(shouldArchive(task({ manual: 100, completedAt: local(2026, 11, 27, 9).toISOString() }), NOW), true)
assert.equal(shouldArchive(task({ manual: 100, completedAt: local(2026, 11, 28, 9).toISOString() }), NOW), false)
assert.equal(shouldArchive(task({ manual: 40, completedAt: null }), NOW), false)
assert.equal(shouldArchive(task({ manual: 100, completedAt: local(2026, 11, 27).toISOString(), daily: true }), NOW), false)
assert.equal(shouldArchive(task({ manual: 100, completedAt: local(2026, 11, 27).toISOString(), weeklyDay: SATURDAY }), NOW), false)

// 5. Daily roll: yesterday's KO resets, and a missed date-only deadline moves to
//    today's end of day. An explicit time keeps its clock time.
const rolledDaily = rollDailyTask(
  task({ daily: true, manual: 100, completedAt: local(2026, 11, 27, 9).toISOString(), dueAt: endOfDayIso(0, local(2026, 11, 27)) }),
  NOW
)
assert.equal(rolledDaily.manual, 0)
assert.equal(rolledDaily.completedAt, null)
assert.equal(localDateKey(rolledDaily.dueAt), '2026-11-28')
assert.equal(isDateOnlyDue(rolledDaily.dueAt), true)

const rolledTimed = rollDailyTask(
  task({ daily: true, dueAt: local(2026, 11, 27, 18, 0).toISOString() }),
  NOW
)
assert.equal(localDateKey(rolledTimed.dueAt), '2026-11-28')
assert.equal(new Date(rolledTimed.dueAt).getHours(), 18)
assert.equal(new Date(rolledTimed.dueAt).getMinutes(), 0)

// Nothing to do: same object back, so callers can detect "unchanged".
const settledDaily = task({ daily: true, manual: 0, dueAt: endOfDayIso(0, NOW) })
assert.equal(rollDailyTask(settledDaily, NOW), settledDaily)
assert.equal(rollDailyTask(task({ dueAt: endOfDayIso(0, NOW) }), NOW).daily, false)

// 6. Weekly roll: resets only on its own weekday, and a missed deadline moves to
//    the coming occurrence.
const weeklyOnDay = rollWeeklyTask(
  task({ weeklyDay: SATURDAY, manual: 100, completedAt: local(2026, 11, 21, 10).toISOString() }),
  NOW
)
assert.equal(weeklyOnDay.manual, 0)
assert.equal(weeklyOnDay.completedAt, null)

const weeklyMidWeek = task({ weeklyDay: 1, manual: 100, completedAt: local(2026, 11, 23, 10).toISOString() })
assert.equal(rollWeeklyTask(weeklyMidWeek, NOW), weeklyMidWeek)

const weeklyMissed = rollWeeklyTask(
  task({ weeklyDay: 1, dueAt: endOfDayIso(0, local(2026, 11, 23)) }),
  NOW
)
assert.equal(localDateKey(weeklyMissed.dueAt), '2026-11-30')
assert.equal(isDateOnlyDue(weeklyMissed.dueAt), true)

// 7. weeklyDueIso always lands on the requested weekday at the end of that day.
for (const weekday of [0, 1, 2, 3, 4, 5, 6]) {
  const due = new Date(weeklyDueIso(weekday, NOW))
  assert.equal(due.getDay(), weekday)
  assert.equal(due.getHours(), 23)
  assert.equal(due.getMinutes(), 59)
  assert.equal(due.getTime() >= new Date(localDateKey(NOW)).getTime(), true)
}

// 8. One damaged section must not take the others down with it.
const sections = normalizeBoardSections({
  tasks: 'not-an-array',
  archived: [],
  notes: [{ id: 'n1', text: 'keep me', taskIds: [], createdAt: 'x', updatedAt: 'x' }],
  annotations: [{ id: 'a1', date: '2026-11-28', text: 'keep me too' }]
})
assert.deepEqual(sections.board.tasks, [])
assert.equal(sections.board.notes.length, 1)
assert.equal(sections.board.annotations.length, 1)
assert.deepEqual(sections.invalidSections, ['tasks'])

// 9. Numbers shown on the ball.
assert.deepEqual(createEmptyBoard(), { tasks: [], archived: [], notes: [], annotations: [] })
assert.equal(progressOf(task({ manual: 140 })), 100)
assert.equal(progressOf(task({ manual: -20 })), 0)
assert.equal(remainingCount([task({ manual: 100 }), task({ manual: 0 }), task({ manual: 50 })]), 2)
assert.equal(averageProgress([task({ manual: 100 }), task({ manual: 0 })]), 50)
assert.equal(averageProgress([]), 0)

console.log('task logic tests passed')
