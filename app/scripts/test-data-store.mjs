import assert from 'node:assert/strict'
import {
  existsSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  writeFileSync
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createRequire } from 'node:module'

const require = createRequire(import.meta.url)
const { createTaskStore } = require('../.tmp/store-test/main/data-store.js')
const { createSettingsStore } = require('../.tmp/store-test/main/settings-store.js')
const {
  endOfDayIso,
  formatTaskDue,
  isDone,
  isTaskOverdue,
  localDateKey,
  normalizeBoard,
  normalizeTasks,
  progressOf,
  rollWeeklyTask,
  shouldArchive,
  weeklyDueIso
} = require('../.tmp/store-test/shared/tasks.js')

const directory = mkdtempSync(join(tmpdir(), 'ddlorb-store-'))
const store = createTaskStore(directory)
const list = () => readdirSync(directory)

try {
  // 1. A brand-new profile starts with an empty board on disk (v0.2.1: no demo
  //    tasks, no stale product name on the first screen).
  const seeded = store.load()
  assert.equal(seeded.tasks.length, 0)
  assert.deepEqual(seeded.archived, [])
  assert.deepEqual(seeded.notes, [])
  assert.deepEqual(seeded.annotations, [])
  assert.ok(!('memos' in seeded))
  assert.ok(existsSync(store.file))
  const firstDisk = JSON.parse(readFileSync(store.file, 'utf8'))
  assert.deepEqual(firstDisk, {
    tasks: [],
    archived: [],
    notes: [],
    annotations: []
  })
  assert.equal(store.notice(), null)
  assert.ok(!list().some((name) => name.endsWith('.tmp')))

  // 2. Saving tasks, a note and an annotation writes the v0.2 envelope,
  //    keeps the old file as .bak, and leaves no .tmp behind.
  const custom = {
    id: 'custom',
    title: '带截止时间的任务',
    dueAt: '2026-10-20T07:30:00.000Z',
    daily: false,
    weeklyDay: null,
    manual: 0,
    completedAt: null,
    pinned: false
  }
  const saved = store.save({
    tasks: [custom],
    archived: [],
    notes: [
      {
        id: 'n1',
        text: '关联两个任务的笔记',
        taskIds: ['custom', 't2'],
        createdAt: '2026-11-20T10:00:00.000Z',
        updatedAt: '2026-11-21T10:00:00.000Z'
      }
    ],
    annotations: [
      {
        id: 'a1',
        date: '2026-11-27',
        text: '考试周',
        createdAt: '2026-11-20T10:00:00.000Z'
      }
    ]
  })
  assert.equal(saved.tasks[0].dueAt, custom.dueAt)
  assert.equal(saved.tasks.length, 1)
  assert.deepEqual(saved.archived, [])
  assert.equal(saved.notes.length, 1)
  assert.deepEqual(saved.notes[0].taskIds, ['custom', 't2'])
  assert.equal(saved.annotations.length, 1)
  assert.equal(saved.annotations[0].date, '2026-11-27')

  const disk = JSON.parse(readFileSync(store.file, 'utf8'))
  assert.equal(disk.tasks[0].title, '带截止时间的任务')
  assert.equal(disk.tasks[0].dueAt, custom.dueAt)
  assert.equal(disk.notes[0].text, '关联两个任务的笔记')
  assert.equal(disk.annotations[0].text, '考试周')
  assert.deepEqual(Object.keys(disk).sort(), [
    'annotations',
    'archived',
    'notes',
    'tasks'
  ])
  assert.ok(existsSync(`${store.file}.bak`))
  const backup = JSON.parse(readFileSync(`${store.file}.bak`, 'utf8'))
  assert.equal(backup.tasks.length, 0)
  assert.ok(!list().some((name) => name.endsWith('.tmp')))

  // 2b. Section-level tolerance: a broken `tasks` key must not take the notes,
  //     annotations or archive down with it, and must not quarantine the file.
  const corruptBefore = list().filter((name) =>
    name.startsWith('tasks.json.corrupt-')
  ).length
  writeFileSync(
    store.file,
    JSON.stringify({
      tasks: 'not-an-array',
      archived: [
        {
          id: 'a-keep',
          title: '旧归档',
          completedAt: '2026-11-20T10:00:00.000Z',
          archivedAt: '2026-11-21T10:00:00.000Z'
        }
      ],
      notes: [
        {
          id: 'n-keep',
          text: '坏段旁边的笔记',
          taskIds: [],
          createdAt: '2026-11-20T10:00:00.000Z',
          updatedAt: '2026-11-20T10:00:00.000Z'
        }
      ],
      annotations: [
        {
          id: 'an-keep',
          date: '2026-11-27',
          text: '坏段旁边的标注',
          createdAt: '2026-11-20T10:00:00.000Z'
        }
      ]
    }),
    'utf8'
  )
  const partial = store.load()
  assert.equal(partial.tasks.length, 0)
  assert.equal(partial.archived.length, 1)
  assert.equal(partial.archived[0].title, '旧归档')
  assert.equal(partial.notes.length, 1)
  assert.equal(partial.notes[0].text, '坏段旁边的笔记')
  assert.equal(partial.annotations.length, 1)
  assert.equal(partial.annotations[0].text, '坏段旁边的标注')
  assert.equal(
    list().filter((name) => name.startsWith('tasks.json.corrupt-')).length,
    corruptBefore,
    'a single broken section must not quarantine the whole file'
  )
  const sectionNotice = store.notice()
  assert.equal(sectionNotice?.kind, 'sections')
  assert.deepEqual(sectionNotice.sections, ['tasks'])
  assert.ok(!sectionNotice.message.includes('.corrupt-'))

  // Garbage entries inside a readable array are still dropped per entry.
  writeFileSync(
    store.file,
    JSON.stringify({ tasks: [null, { id: 'ok', title: '仅剩一条' }], notes: [] }),
    'utf8'
  )
  const mixed = store.load()
  assert.equal(mixed.tasks.length, 1)
  assert.equal(mixed.tasks[0].title, '仅剩一条')
  assert.equal(store.notice(), null, 'a readable section clears the warning')

  // 3. An unparseable main file is quarantined and the valid .bak is restored.
  //    The panel is told where the damaged file went.
  writeFileSync(store.file, '{ this is not json', 'utf8')
  const recovered = store.load()
  assert.equal(recovered.tasks.length, 0)
  const corruptName = list().find((name) =>
    name.startsWith('tasks.json.corrupt-')
  )
  assert.ok(corruptName, 'corrupt file should be renamed, not deleted')
  const quarantineNotice = store.notice()
  assert.equal(quarantineNotice?.kind, 'recovered')
  assert.equal(quarantineNotice.path, join(directory, corruptName))
  assert.equal(quarantineNotice.backupPath, `${store.file}.bak`)
  assert.ok(
    quarantineNotice.message.includes(corruptName),
    'the notice must name the quarantined file'
  )
  const reseeded = JSON.parse(readFileSync(store.file, 'utf8'))
  assert.equal(reseeded.tasks.length, 0)
  assert.equal(reseeded.notes.length, 0)

  // A successful save drops the warning.
  store.save({ tasks: [], archived: [], notes: [], annotations: [] })
  assert.equal(store.notice(), null)

  // 4. Deleting every task persists too (restart must not resurrect them).
  store.save({ tasks: [] })
  assert.equal(store.load().tasks.length, 0)
  assert.equal(JSON.parse(readFileSync(store.file, 'utf8')).tasks.length, 0)
  assert.deepEqual(store.load().notes, [])
  assert.deepEqual(store.load().annotations, [])

  // 5. Invalid IPC payloads must not touch the file.
  assert.throws(() => store.save({ tasks: {} }))
  assert.throws(() => normalizeTasks([1, 2, 3]))
  assert.equal(JSON.parse(readFileSync(store.file, 'utf8')).tasks.length, 0)

  // 6. KO tasks archive only after their completion day ends.
  const archiveNow = new Date(2026, 9, 18, 0, 5)
  const makeTask = (id, completedAt, manual = 100) => ({
    id,
    title: id,
    dueAt: null,
    daily: false,
    manual,
    completedAt
  })
  store.save({
    tasks: [
      makeTask('yesterday', new Date(2026, 9, 17, 23, 30).toISOString()),
      makeTask('today', new Date(2026, 9, 18, 0, 2).toISOString()),
      makeTask('open', null, 40)
    ],
    archived: [],
    notes: [],
    annotations: []
  })
  const archivedResult = store.archiveDue(archiveNow)
  assert.equal(archivedResult.changed, true)
  assert.equal(archivedResult.board.tasks.length, 2)
  assert.equal(archivedResult.board.archived.length, 1)
  assert.equal(archivedResult.board.archived[0].title, 'yesterday')
  assert.equal('subtasks' in archivedResult.board.archived[0], false)
  assert.equal(
    archivedResult.board.tasks.some((task) => task.id === 'yesterday'),
    false
  )
  assert.equal(
    archivedResult.board.tasks.some((task) => task.id === 'today'),
    true
  )
  assert.equal(JSON.parse(readFileSync(store.file, 'utf8')).archived.length, 1)
  assert.equal(store.load().archived.length, 1)
  assert.equal(store.archiveDue(archiveNow).changed, false)

  // 6b. Daily tasks roll instead of archiving: yesterday's completion resets
  //     progress to 0, today's KO stays, an overdue deadline moves to today.
  const dailyNow = new Date(2026, 9, 18, 9, 0)
  const makeDaily = (id, options = {}) => ({
    id,
    title: id,
    dueAt: options.dueAt ?? null,
    daily: true,
    manual: options.manual ?? 0,
    completedAt: options.completedAt ?? null
  })
  store.save({
    tasks: [
      makeDaily('daily-done-yesterday', {
        completedAt: new Date(2026, 9, 17, 10, 0).toISOString(),
        dueAt: new Date(2026, 9, 17, 23, 59, 59, 999).toISOString(),
        manual: 100
      }),
      makeDaily('daily-done-today', {
        completedAt: new Date(2026, 9, 18, 1, 0).toISOString(),
        dueAt: new Date(2026, 9, 18, 7, 0).toISOString(),
        manual: 100
      }),
      makeDaily('daily-late', {
        dueAt: new Date(2026, 9, 17, 18, 0).toISOString(),
        manual: 40
      }),
      makeTask('normal-yesterday', new Date(2026, 9, 17, 12, 0).toISOString())
    ],
    archived: [],
    notes: [],
    annotations: []
  })
  const dailyResult = store.archiveDue(dailyNow)
  assert.equal(dailyResult.changed, true)
  const byId = new Map(dailyResult.board.tasks.map((task) => [task.id, task]))
  const rolled = byId.get('daily-done-yesterday')
  assert.ok(rolled, 'daily completed yesterday must stay in tasks')
  assert.equal(rolled.completedAt, null)
  assert.equal(rolled.manual, 0)
  assert.equal(progressOf(rolled), 0)
  assert.equal(localDateKey(rolled.dueAt), '2026-10-18')
  assert.equal(new Date(rolled.dueAt).getHours(), 23)
  assert.equal(new Date(rolled.dueAt).getMinutes(), 59)

  const doneToday = byId.get('daily-done-today')
  assert.ok(doneToday, 'daily completed today must stay KO')
  assert.notEqual(doneToday.completedAt, null)
  assert.equal(isDone(doneToday), true)

  const late = byId.get('daily-late')
  assert.ok(late)
  assert.equal(localDateKey(late.dueAt), '2026-10-18')
  assert.equal(new Date(late.dueAt).getHours(), 18)
  assert.equal(late.completedAt, null)

  assert.equal(byId.has('normal-yesterday'), false)
  assert.equal(
    dailyResult.board.archived.some((task) => task.id === 'normal-yesterday'),
    true
  )
  assert.equal(
    dailyResult.board.archived.some((task) => task.daily),
    false
  )
  assert.equal(store.archiveDue(dailyNow).changed, false)

  // 7. Legacy shapes load without migration: a bare task array is still
  //    accepted, and old `subtasks` / `memos` fields are dropped.
  writeFileSync(
    store.file,
    JSON.stringify([{ id: 'legacy-only', title: '旧数组任务' }]),
    'utf8'
  )
  const migrated = store.load()
  assert.equal(migrated.tasks.length, 1)
  assert.equal(migrated.tasks[0].title, '旧数组任务')
  assert.deepEqual(migrated.archived, [])
  assert.deepEqual(migrated.notes, [])
  assert.deepEqual(migrated.annotations, [])
  assert.equal(normalizeBoard({ tasks: [] }).tasks.length, 0)

  const oldEnvelope = normalizeBoard({
    tasks: [
      {
        id: 'old-task',
        title: '旧子任务任务',
        manual: 30,
        groupId: 'g-old',
        subtasks: [
          { id: 's1', title: '一', done: true, percent: 50 },
          { id: 's2', title: '二', done: false, percent: 50 }
        ]
      }
    ],
    groups: [{ id: 'g-old', title: '旧分组', collapsed: false }],
    archived: [
      {
        id: 'old-archived',
        title: '旧归档任务',
        completedAt: '2026-11-20T10:00:00.000Z',
        groupTitle: '旧分组'
      }
    ],
    memos: [{ id: 'm1', text: '旧备忘', date: '2026-10-18' }]
  })
  assert.equal(oldEnvelope.tasks.length, 1)
  assert.equal('subtasks' in oldEnvelope.tasks[0], false)
  assert.equal('groupId' in oldEnvelope.tasks[0], false)
  assert.equal('groups' in oldEnvelope, false)
  assert.equal('groupTitle' in oldEnvelope.archived[0], false)
  assert.equal(oldEnvelope.tasks[0].manual, 30)
  assert.equal(progressOf(oldEnvelope.tasks[0]), 30)
  assert.equal('memos' in oldEnvelope, false)
  assert.deepEqual(oldEnvelope.notes, [])
  assert.deepEqual(oldEnvelope.annotations, [])

  // 7b. Notes and annotations normalise defensively.
  const withNotes = normalizeBoard({
    tasks: [],
    notes: [
      {
        id: 'n1',
        text: '第一篇',
        taskIds: ['t1', 't1', '  ', 7, 't2'],
        createdAt: '2026-11-20T10:00:00.000Z'
      },
      { id: 'n2', text: '', taskIds: [] },
      { id: 'n3' }
    ],
    annotations: [
      {
        id: 'a1',
        date: '2026-11-27',
        text: '考试',
        createdAt: '2026-11-20T10:00:00.000Z'
      },
      { id: 'a2', date: '2026-11-31', text: '不存在的日子' },
      { id: 'a3', date: '2026-11-28' }
    ]
  })
  assert.equal(withNotes.notes.length, 3)
  assert.deepEqual(withNotes.notes[0].taskIds, ['t1', 't2'])
  assert.equal(withNotes.notes[0].updatedAt, withNotes.notes[0].createdAt)
  assert.equal(withNotes.notes[1].text, '')
  assert.equal(withNotes.notes[2].text, '')
  assert.equal(withNotes.annotations.length, 2)
  assert.equal(withNotes.annotations[0].date, '2026-11-27')
  assert.equal(withNotes.annotations[1].date, '2026-11-28')
  assert.equal(withNotes.annotations[1].text, '')

  // Editors sometimes add a UTF-8 BOM; it should not quarantine the store.
  writeFileSync(
    store.file,
    `\uFEFF${JSON.stringify({
      tasks: [],
      archived: [],
      notes: [],
      annotations: []
    })}`,
    'utf8'
  )
  assert.equal(store.load().tasks.length, 0)

  // 8. Legacy L0 localStorage rows are normalised instead of crashing, and
  //    progress is now purely the hand-set value.
  const legacy = normalizeTasks([
    {
      id: 'legacy',
      title: '旧数据',
      due: '昨天 18:00',
      overdue: true,
      manual: 150,
      subtasks: [{ id: 's1', title: '旧子任务', done: true, percent: 100 }]
    }
  ])
  assert.equal(legacy[0].dueAt, null)
  assert.equal(legacy[0].dueLabel, '昨天 18:00')
  assert.equal(legacy[0].manual, 100)
  assert.equal(progressOf(legacy[0]), 100)
  assert.equal(isDone(legacy[0]), true)
  assert.equal('subtasks' in legacy[0], false)

  const half = normalizeTasks([{ id: 'half', title: '一半', manual: 49.6 }])
  assert.equal(half[0].manual, 50)
  assert.equal(progressOf(half[0]), 50)
  assert.equal(isDone(half[0]), false)

  const now = new Date(2026, 9, 18, 13, 0, 0)
  const base = {
    id: 'x',
    title: 'x',
    daily: false,
    manual: 0
  }
  assert.equal(
    formatTaskDue({ ...base, dueAt: endOfDayIso(0, now) }, now),
    '今天'
  )
  assert.equal(
    formatTaskDue({ ...base, dueAt: endOfDayIso(-1, now) }, now),
    '昨天'
  )
  assert.equal(
    isTaskOverdue(
      { ...base, dueAt: new Date(2026, 9, 17, 18, 0, 0).toISOString() },
      now
    ),
    true
  )
  assert.equal(
    isTaskOverdue(
      {
        ...base,
        manual: 100,
        dueAt: new Date(2026, 9, 17, 18, 0, 0).toISOString()
      },
      now
    ),
    false
  )

  // 6c. Weekly recurrence: completed tasks reset on their weekday, missed
  //     deadlines move to the coming occurrence, and they never archive.
  const monday = (h = 23, m = 59) =>
    new Date(2026, 10, 23, h, m, 0, 0).toISOString()
  assert.equal(
    localDateKey(weeklyDueIso(1, new Date(2026, 10, 27, 12, 0))),
    '2026-11-30'
  )
  const weeklyTask = (id, completedAt, dueAt = monday()) => ({
    id,
    title: id,
    dueAt,
    daily: false,
    weeklyDay: 1,
    manual: completedAt ? 100 : 40,
    completedAt
  })

  const doneLastMonday = weeklyTask('weekly-done', monday(20, 0))
  const resetNextMonday = rollWeeklyTask(
    doneLastMonday,
    new Date(2026, 10, 30, 9, 0)
  )
  assert.equal(resetNextMonday.completedAt, null)
  assert.equal(resetNextMonday.manual, 0)
  assert.equal(localDateKey(resetNextMonday.dueAt), '2026-11-30')

  const sameWeek = rollWeeklyTask(doneLastMonday, new Date(2026, 10, 24, 9, 0))
  assert.equal(
    sameWeek.completedAt,
    doneLastMonday.completedAt,
    'no completion reset between weekly occurrences'
  )
  assert.equal(sameWeek.manual, 100)
  assert.equal(localDateKey(sameWeek.dueAt), '2026-11-30')

  const missed = weeklyTask('weekly-missed', null)
  const moved = rollWeeklyTask(missed, new Date(2026, 10, 24, 9, 0))
  assert.equal(localDateKey(moved.dueAt), '2026-11-30')

  const finished = weeklyTask('weekly-finished', monday(20, 0))
  assert.equal(
    shouldArchive(finished, new Date(2026, 10, 24, 9, 0)),
    false,
    'weekly tasks never archive'
  )

  // 9. Settings: defaults, atomic save with .bak, bad values normalised,
  //    corrupt file quarantined and replaced by defaults. The retired
  //    fontScale field is ignored on read and dropped on the next save.
  const settings = createSettingsStore(directory)
  assert.ok(!existsSync(settings.file), 'settings.json is not created on load')
  const defaults = settings.load()
  assert.equal('fontScale' in defaults, false)
  assert.equal(defaults.accentColor, null)
  assert.equal(defaults.foregroundColor, null)
  assert.equal(defaults.orbImage, null)
  assert.equal(defaults.orbZoom, 1)
  assert.equal(defaults.orbX, 0)
  assert.equal(defaults.orbY, 0)
  assert.equal(defaults.orbRing, true)
  assert.equal(defaults.headerBadge, '01')
  assert.equal(defaults.headerTitle, 'DASHBOARD')
  assert.equal(defaults.ballX, null)
  assert.equal(defaults.ballY, null)
  assert.equal(defaults.ballDisplayId, null)
  assert.equal(defaults.hardwareAcceleration, true)
  // The skin is a closed set; anything else falls back to the dark default.
  assert.equal(defaults.skin, 'night')
  assert.equal(settings.save({ skin: 'mist' }).skin, 'mist')
  assert.equal(settings.save({ skin: 'neon' }).skin, 'night')
  assert.equal(
    settings.save({ hardwareAcceleration: false }).hardwareAcceleration,
    false
  )
  assert.equal(
    settings.save({ hardwareAcceleration: 'not-a-boolean' }).hardwareAcceleration,
    true
  )

  // A non-square picture already overflows at zoom 1, so an offset is legal
  // there. The renderer clamps it to the real pan limit; saving must not zero it.
  assert.equal(settings.save({ orbImage: 'orb.png', orbZoom: 1, orbX: 100 }).orbX, 100)
  assert.equal(settings.save({ orbZoom: 1, orbX: -100, orbY: 60 }).orbY, 60)
  // Large offsets produced by wide pictures are legitimate; only absurd
  // numbers hit the numeric sanity ceiling.
  assert.equal(settings.save({ orbZoom: 3, orbX: 99999 }).orbX, 99999)
  assert.equal(settings.save({ orbZoom: 3, orbY: -99999 }).orbY, -99999)
  assert.equal(settings.save({ orbX: 1e15 }).orbX, 1_000_000_000)
  assert.equal(settings.save({ orbX: -1e15 }).orbX, -1_000_000_000)
  // Zoom itself stays 1..3.
  assert.equal(settings.save({ orbZoom: 10 }).orbZoom, 3)
  assert.equal(settings.save({ orbZoom: 0 }).orbZoom, 1)

  const savedColors = settings.save({
    accentColor: '#39C5BB',
    foregroundColor: '#FFFFFF'
  })
  assert.equal(savedColors.accentColor, '#39c5bb')
  assert.equal(savedColors.foregroundColor, '#ffffff')
  assert.ok(existsSync(settings.file))
  const onDisk = JSON.parse(readFileSync(settings.file, 'utf8'))
  assert.equal(onDisk.accentColor, '#39c5bb')
  assert.deepEqual(Object.keys(onDisk).sort(), [
    'accentColor',
    'ballDisplayId',
    'ballX',
    'ballY',
    'foregroundColor',
    'hardwareAcceleration',
    'headerBadge',
    'headerTitle',
    'orbImage',
    'orbRing',
    'orbX',
    'orbY',
    'orbZoom',
    'skin'
  ])
  assert.ok(!list().some((name) => name === 'settings.json.tmp'))

  settings.save({ accentColor: '#ff9f1a' })
  assert.ok(existsSync(`${settings.file}.bak`))
  const merged = settings.load()
  assert.equal(merged.accentColor, '#ff9f1a')
  assert.equal('fontScale' in merged, false)

  const cropped = settings.save({
    orbZoom: 2,
    orbX: 12.34,
    orbY: -8.9
  })
  assert.equal(cropped.orbZoom, 2)
  assert.equal(cropped.orbX, 12.34)
  assert.equal(cropped.orbY, -8.9)

  const header = settings.save({ headerBadge: '42', headerTitle: 'NIGHT' })
  assert.equal(header.headerBadge, '42')
  assert.equal(header.headerTitle, 'NIGHT')
  const blankHeader = settings.save({ headerBadge: '   ', headerTitle: '' })
  assert.equal(blankHeader.headerBadge, '01')
  assert.equal(blankHeader.headerTitle, 'DASHBOARD')

  assert.equal(settings.save({ orbRing: false }).orbRing, false)
  assert.equal(settings.save({ orbRing: true }).orbRing, true)

  assert.equal(settings.save({ orbZoom: 1.05 }).orbZoom, 1.05)

  // orb-fit.ts applies the real pan limit; the store keeps legits percents.
  const clampedCrop = settings.save({ orbZoom: 9, orbX: 999, orbY: -999 })
  assert.equal(clampedCrop.orbZoom, 3)
  assert.equal(clampedCrop.orbX, 999)
  assert.equal(clampedCrop.orbY, -999)
  assert.equal(settings.save({ orbX: 5000 }).orbX, 5000)
  assert.equal(settings.save({ orbX: 1150 }).orbX, 1150)

  // v0.2.1: the floating ball remembers where it was dropped. Negative
  // coordinates are valid (a monitor left of the primary one).
  const placed = settings.save({
    ballX: -1500,
    ballY: 240,
    ballDisplayId: 987654
  })
  assert.equal(placed.ballX, -1500)
  assert.equal(placed.ballY, 240)
  assert.equal(placed.ballDisplayId, 987654)
  const roundedBall = settings.save({
    ballX: 12.6,
    ballY: -3.4,
    ballDisplayId: 7.5
  })
  assert.equal(roundedBall.ballX, 13)
  assert.equal(roundedBall.ballY, -3)
  assert.equal(roundedBall.ballDisplayId, 8)
  const badBall = settings.save({ ballX: 'left', ballY: null, ballDisplayId: {} })
  assert.equal(badBall.ballX, null)
  assert.equal(badBall.ballY, null)
  assert.equal(badBall.ballDisplayId, null)

  const bad = settings.save({
    fontScale: 'huge',
    accentColor: 'not-a-colour',
    orbImage: '  '
  })
  assert.equal('fontScale' in bad, false)
  assert.equal(bad.accentColor, null)
  assert.equal(bad.orbImage, null)

  writeFileSync(settings.file, '{ broken json', 'utf8')
  const fresh = createSettingsStore(directory)
  const recoveredSettings = fresh.load()
  const expectedBackup = JSON.parse(
    readFileSync(`${settings.file}.bak`, 'utf8')
  )
  assert.deepEqual(recoveredSettings, expectedBackup)
  assert.ok(
    list().some((name) => name.startsWith('settings.json.corrupt-')),
    'corrupt settings should be quarantined but recovered from .bak'
  )

  // A v0.2.0 file from before 9a still loads: fontScale ignored, colours kept.
  writeFileSync(
    settings.file,
    `\uFEFF${JSON.stringify({ fontScale: 'large', accentColor: '#ff9f1a' })}`,
    'utf8'
  )
  const legacySettings = createSettingsStore(directory).load()
  assert.equal('fontScale' in legacySettings, false)
  assert.equal(legacySettings.accentColor, '#ff9f1a')

  // 10. Backup recovery end-to-end: restore usable data, never rotate a
  //     corrupt main into a good backup, and only reset when both copies fail.
  {
    const recoveryDir = mkdtempSync(join(tmpdir(), 'ddlorb-recovery-'))
    const board = (title) => ({
      tasks: [{ id: 'keep', title, manual: 0, daily: false }],
      archived: [],
      notes: [],
      annotations: []
    })
    try {
      const first = createTaskStore(recoveryDir)
      first.load()
      first.save(board('first-good'))
      first.save(board('second-good'))
      assert.equal(
        JSON.parse(readFileSync(`${first.file}.bak`, 'utf8')).tasks[0].title,
        'first-good'
      )

      writeFileSync(first.file, '{ broken', 'utf8')
      const fresh = createTaskStore(recoveryDir)
      const recoveredBoard = fresh.load()
      assert.equal(recoveredBoard.tasks[0].title, 'first-good')
      assert.equal(fresh.notice()?.kind, 'recovered')
      assert.ok(existsSync(fresh.notice().path))
      assert.equal(
        JSON.parse(readFileSync(first.file, 'utf8')).tasks[0].title,
        'first-good',
        'recovered data is written back to the main file'
      )
      assert.equal(
        JSON.parse(readFileSync(`${first.file}.bak`, 'utf8')).tasks[0].title,
        'first-good',
        'the backup itself survives recovery'
      )

      first.save(board('third-good'))
      assert.equal(
        JSON.parse(readFileSync(`${first.file}.bak`, 'utf8')).tasks[0].title,
        'first-good'
      )
      assert.equal(
        JSON.parse(readFileSync(first.file, 'utf8')).tasks[0].title,
        'third-good'
      )

      // A save before any load() still must not rotate invalid JSON into .bak.
      writeFileSync(first.file, 'not-json-at-all', 'utf8')
      first.save(board('fourth-good'))
      assert.equal(
        JSON.parse(readFileSync(`${first.file}.bak`, 'utf8')).tasks[0].title,
        'first-good'
      )
      assert.equal(
        JSON.parse(readFileSync(first.file, 'utf8')).tasks[0].title,
        'fourth-good'
      )

      // An accidentally deleted main file is also restored from .bak.
      first.save(board('fifth-good'))
      rmSync(first.file, { force: true })
      const afterDeleteStore = createTaskStore(recoveryDir)
      const afterDelete = afterDeleteStore.load()
      assert.equal(afterDelete.tasks[0].title, 'fourth-good')
      assert.equal(afterDeleteStore.notice()?.kind, 'recovered')

      // JSON-valid but structurally invalid roots also fall back to the backup.
      writeFileSync(first.file, '{}', 'utf8')
      const afterEmptyObject = createTaskStore(recoveryDir)
      assert.equal(afterEmptyObject.load().tasks[0].title, 'fourth-good')
      assert.equal(afterEmptyObject.notice()?.kind, 'recovered')

      // A partially damaged main (one bad section) keeps its usable sections,
      // and the first save after that must not rotate the damaged main into
      // the last fully good backup.
      const sectionDir = mkdtempSync(join(tmpdir(), 'ddlorb-sections-'))
      try {
        const sectionStore = createTaskStore(sectionDir)
        sectionStore.load()
        sectionStore.save({ ...board('good-v1'), notes: [] })
        sectionStore.save({ ...board('good-v2'), notes: [] })
        assert.equal(
          JSON.parse(readFileSync(`${sectionStore.file}.bak`, 'utf8')).tasks[0].title,
          'good-v1'
        )
        writeFileSync(
          sectionStore.file,
          JSON.stringify({ tasks: 'not-an-array', archived: [], notes: [], annotations: [] }),
          'utf8'
        )
        const partial = sectionStore.load()
        assert.equal(partial.tasks.length, 0)
        assert.equal(sectionStore.notice()?.kind, 'sections')
        sectionStore.save({ ...board('after-damage'), notes: [] })
        assert.equal(
          JSON.parse(readFileSync(`${sectionStore.file}.bak`, 'utf8')).tasks[0].title,
          'good-v1',
          'the good backup survives the first save after partial damage'
        )
        assert.equal(
          JSON.parse(readFileSync(sectionStore.file, 'utf8')).tasks[0].title,
          'after-damage'
        )
      } finally {
        rmSync(sectionDir, { recursive: true, force: true })
      }

      // Both copies unusable: quarantine the main file and start empty.
      const brokenDir = mkdtempSync(join(tmpdir(), 'ddlorb-broken-'))
      try {
        const broken = createTaskStore(brokenDir)
        broken.load()
        broken.save(board('only-good'))
        broken.save(board('second'))
        writeFileSync(broken.file, 'not json', 'utf8')
        writeFileSync(`${broken.file}.bak`, 'also not json', 'utf8')
        const afterBoth = createTaskStore(brokenDir)
        assert.equal(afterBoth.load().tasks.length, 0)
        assert.equal(afterBoth.notice()?.kind, 'quarantined')
        assert.ok(afterBoth.notice()?.path)
      } finally {
        rmSync(brokenDir, { recursive: true, force: true })
      }

      // `{}` is not a valid board envelope and must not silently become an
      // empty board.
      const emptyObjectDir = mkdtempSync(join(tmpdir(), 'ddlorb-emptyobj-'))
      try {
        const emptyObj = createTaskStore(emptyObjectDir)
        emptyObj.load()
        writeFileSync(emptyObj.file, '{}', 'utf8')
        const reloaded = createTaskStore(emptyObjectDir)
        assert.equal(reloaded.load().tasks.length, 0)
        assert.equal(reloaded.notice()?.kind, 'quarantined')
      } finally {
        rmSync(emptyObjectDir, { recursive: true, force: true })
      }
    } finally {
      rmSync(recoveryDir, { recursive: true, force: true })
    }
  }

  // 11. Settings whose JSON parses but is not an object (null / array) are
  //     treated as damaged too, so a valid backup is restored.
  {
    const settingsDir = mkdtempSync(join(tmpdir(), 'ddlorb-settings-recover-'))
    try {
      const settingsStore = createSettingsStore(settingsDir)
      settingsStore.save({ skin: 'paper', accentColor: '#112233' })
      settingsStore.save({ skin: 'mist', accentColor: '#445566' })
      writeFileSync(settingsStore.file, 'null', 'utf8')
      const recoveredStore = createSettingsStore(settingsDir)
      const recovered = recoveredStore.load()
      assert.equal(recovered.skin, 'paper')
      assert.equal(recovered.accentColor, '#112233')
      assert.ok(
        readdirSync(settingsDir).some((name) =>
          name.startsWith('settings.json.corrupt-')
        )
      )
      writeFileSync(recoveredStore.file, '{}', 'utf8')
      // An object is schema-normalized (not treated as corrupt).
      assert.equal(createSettingsStore(settingsDir).load().skin, 'night')
    } finally {
      rmSync(settingsDir, { recursive: true, force: true })
    }
  }

  console.log('data-store tests passed')
} finally {
  rmSync(directory, { recursive: true, force: true })
}
