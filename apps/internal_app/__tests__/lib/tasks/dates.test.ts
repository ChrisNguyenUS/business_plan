import { addDays, dueTone, groupTasks, sortTasks, todayInTexas } from '@/lib/tasks/dates'

it('uses the Texas day, not the UTC day', () => {
  // 8 pm Central on Dec 4 is already Dec 5 in UTC.
  expect(todayInTexas(new Date('2026-12-05T02:00:00Z'))).toBe('2026-12-04')
  expect(todayInTexas(new Date('2026-12-05T06:30:00Z'))).toBe('2026-12-05')
  // Summer (CDT, UTC-5).
  expect(todayInTexas(new Date('2026-07-01T04:59:00Z'))).toBe('2026-06-30')
})

it('adds days across months and years', () => {
  expect(addDays('2026-12-30', 3)).toBe('2027-01-02')
  expect(addDays('2026-03-01', -1)).toBe('2026-02-28')
})

it('tints overdue and today', () => {
  expect(dueTone('2026-12-03', '2026-12-04')).toBe('overdue')
  expect(dueTone('2026-12-04', '2026-12-04')).toBe('today')
  expect(dueTone('2026-12-05', '2026-12-04')).toBeNull()
  expect(dueTone(null, '2026-12-04')).toBeNull()
})

const t = (id: string, due_on: string | null, done_at: string | null = null) => ({ id, due_on, done_at })

it('groups open tasks into overdue, today, the next 7 days and no date', () => {
  const tasks = [
    t('late', '2026-12-03'),
    t('now', '2026-12-04'),
    t('soon', '2026-12-11'),
    t('far', '2026-12-12'),
    t('none', null),
    t('finished', '2026-12-01', '2026-12-02T10:00:00Z'),
  ]
  const groups = groupTasks(tasks, '2026-12-04')
  expect(groups.overdue.map((x) => x.id)).toEqual(['late'])
  expect(groups.today.map((x) => x.id)).toEqual(['now'])
  expect(groups.upcoming.map((x) => x.id)).toEqual(['soon'])
  expect(groups.noDate.map((x) => x.id)).toEqual(['none'])
})

it('keeps tasks due after the next 7 days in a later group so they never vanish', () => {
  const groups = groupTasks([t('far', '2026-12-12'), t('farther', '2027-01-20')], '2026-12-04')
  expect(groups.upcoming).toEqual([])
  expect(groups.later.map((x) => x.id)).toEqual(['far', 'farther'])
})

it('sorts open by due date (no date last), then done', () => {
  const sorted = sortTasks([t('none', null), t('done', '2026-12-01', 'x'), t('b', '2026-12-09'), t('a', '2026-12-02')])
  expect(sorted.map((x) => x.id)).toEqual(['a', 'b', 'none', 'done'])
})
