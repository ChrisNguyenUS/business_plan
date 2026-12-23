// apps/crm/__tests__/lib/followup/status.test.ts
import { chicagoDay, dayOfDate, followUpStatus } from '@/lib/followup/status'

// 2026-12-15 10:00 in Chicago (CST, UTC-6) = 16:00Z
const NOW = new Date('2026-12-15T16:00:00Z')
const daysAgo = (n: number) => new Date(NOW.getTime() - n * 86_400_000).toISOString()
const base = { last_contacted_at: null as string | null, last_called_at: null as string | null, created_at: daysAgo(30), appointment_at: null as string | null, next_follow_up_on: null as string | null }

describe('chicagoDay', () => {
  it('counts a late-evening Chicago time as the same calendar day', () => {
    // 23:30 CST on Dec 14 = 05:30Z on Dec 15
    expect(chicagoDay(new Date('2026-12-15T05:30:00Z'))).toBe(chicagoDay(new Date('2026-12-14T12:00:00Z')))
  })
  it('moves to the next day after Chicago midnight', () => {
    expect(chicagoDay(new Date('2026-12-15T06:30:00Z')) - chicagoDay(new Date('2026-12-14T12:00:00Z'))).toBe(1)
  })
  it('puts a plain date on the same scale', () => {
    expect(dayOfDate('2026-12-15')).toBe(chicagoDay(NOW))
    expect(dayOfDate('2026-12-16') - chicagoDay(NOW)).toBe(1)
  })
})

describe('followUpStatus', () => {
  it.each(['signed', 'lost'] as const)('never nags about %s', (stage) => {
    expect(followUpStatus({ ...base, stage }, NOW)).toEqual({ level: 'none', days: null, reason: 'closed' })
  })

  it('a new prospect created today and never contacted is yellow', () => {
    expect(followUpStatus({ ...base, stage: 'new', created_at: daysAgo(0) }, NOW)).toEqual({ level: 'yellow', days: 0, reason: 'stale' })
  })
  it('a new prospect created yesterday is red', () => {
    expect(followUpStatus({ ...base, stage: 'new', created_at: daysAgo(1) }, NOW).level).toBe('red')
  })

  it.each([
    ['consulting', 4, 'ok'], ['consulting', 5, 'yellow'], ['consulting', 9, 'yellow'], ['consulting', 10, 'red'],
    ['hot', 1, 'ok'], ['hot', 2, 'yellow'], ['hot', 4, 'red'],
    ['deciding', 1, 'ok'], ['deciding', 2, 'yellow'], ['deciding', 5, 'red'],
  ] as const)('%s contacted %i days ago is %s', (stage, days, level) => {
    expect(followUpStatus({ ...base, stage, last_called_at: daysAgo(days) }, NOW)).toMatchObject({ level, days })
  })

  it('uses created_at when there is no conversation yet', () => {
    expect(followUpStatus({ ...base, stage: 'consulting', created_at: daysAgo(6) }, NOW)).toMatchObject({ level: 'yellow', days: 6 })
  })

  it('an appointment later today is yellow with its own reason', () => {
    const appt = new Date('2026-12-15T21:00:00Z').toISOString() // 15:00 Chicago
    expect(followUpStatus({ ...base, stage: 'appointment', appointment_at: appt, last_called_at: daysAgo(3) }, NOW))
      .toMatchObject({ level: 'yellow', reason: 'appointment_today' })
  })
  it('an appointment in the future is ok even if the last talk was long ago', () => {
    expect(followUpStatus({ ...base, stage: 'appointment', appointment_at: daysAgo(-3), last_called_at: daysAgo(20) }, NOW))
      .toMatchObject({ level: 'ok', reason: 'fresh' })
  })
  it('a missed appointment with no talk since is red', () => {
    expect(followUpStatus({ ...base, stage: 'appointment', appointment_at: daysAgo(1), last_called_at: daysAgo(3) }, NOW))
      .toMatchObject({ level: 'red', reason: 'appointment_overdue' })
  })
  it('a past appointment followed by a talk falls back to hot thresholds', () => {
    expect(followUpStatus({ ...base, stage: 'appointment', appointment_at: daysAgo(3), last_contacted_at: daysAgo(2), last_called_at: daysAgo(2) }, NOW))
      .toMatchObject({ level: 'yellow', days: 2, reason: 'stale' })
  })
  it('a call nobody answered resets the stale days but does not close a past appointment', () => {
    expect(followUpStatus({ ...base, stage: 'consulting', last_contacted_at: daysAgo(20), last_called_at: daysAgo(0) }, NOW))
      .toMatchObject({ level: 'ok', days: 0, reason: 'fresh' })
    expect(followUpStatus({ ...base, stage: 'appointment', appointment_at: daysAgo(3), last_called_at: daysAgo(1) }, NOW))
      .toMatchObject({ level: 'red', reason: 'appointment_overdue' })
  })
  it('a chat reply alone does not count as a call', () => {
    expect(followUpStatus({ ...base, stage: 'consulting', last_contacted_at: daysAgo(0), last_called_at: daysAgo(12) }, NOW))
      .toMatchObject({ level: 'red', days: 12, reason: 'stale' })
  })
  it('an appointment stage without a date uses hot thresholds', () => {
    expect(followUpStatus({ ...base, stage: 'appointment', last_called_at: daysAgo(4) }, NOW)).toMatchObject({ level: 'red' })
  })
  it('a follow-up date later on wins over stale thresholds', () => {
    expect(followUpStatus({ ...base, stage: 'consulting', last_called_at: daysAgo(20), next_follow_up_on: '2026-12-18' }, NOW))
      .toMatchObject({ level: 'ok', days: 20, reason: 'scheduled' })
  })
  it('a follow-up date of today is yellow', () => {
    expect(followUpStatus({ ...base, stage: 'hot', last_called_at: daysAgo(1), next_follow_up_on: '2026-12-15' }, NOW))
      .toMatchObject({ level: 'yellow', reason: 'follow_up_today' })
  })
  it('a follow-up date in the past is red even if the last talk was recent', () => {
    expect(followUpStatus({ ...base, stage: 'consulting', last_called_at: daysAgo(1), next_follow_up_on: '2026-12-14' }, NOW))
      .toMatchObject({ level: 'red', reason: 'follow_up_overdue' })
  })
  it('a future appointment still beats an overdue follow-up date', () => {
    expect(followUpStatus({ ...base, stage: 'appointment', appointment_at: daysAgo(-2), next_follow_up_on: '2026-12-10' }, NOW))
      .toMatchObject({ level: 'ok', reason: 'fresh' })
  })
  it('closed prospects ignore the follow-up date', () => {
    expect(followUpStatus({ ...base, stage: 'lost', next_follow_up_on: '2026-12-10' }, NOW).level).toBe('none')
  })
  it('a talk logged a few minutes in the future (clock skew) counts as today', () => {
    expect(followUpStatus({ ...base, stage: 'hot', last_called_at: new Date(NOW.getTime() + 120_000).toISOString() }, NOW))
      .toMatchObject({ level: 'ok', days: 0 })
  })
})

describe('followUpStatus with an exact due time (041)', () => {
  const at = (h: number) => new Date(NOW.getTime() + h * 3_600_000).toISOString()
  it('a time already passed today is overdue', () => {
    expect(followUpStatus({ ...base, stage: 'consulting', last_called_at: daysAgo(1), next_follow_up_at: at(-1) }, NOW)).toMatchObject({ level: 'red', reason: 'follow_up_overdue' })
  })
  it('later today is due today, tomorrow is scheduled', () => {
    expect(followUpStatus({ ...base, stage: 'consulting', last_called_at: daysAgo(1), next_follow_up_at: at(3) }, NOW)).toMatchObject({ level: 'yellow', reason: 'follow_up_today' })
    expect(followUpStatus({ ...base, stage: 'consulting', last_called_at: daysAgo(30), next_follow_up_at: at(24) }, NOW)).toMatchObject({ level: 'ok', reason: 'scheduled' })
  })
  it('counts "today" in the viewer zone', () => {
    // NOW = 10:00 Chicago = 23:00 Vietnam; +2h is still today in Chicago, tomorrow in Vietnam
    const p = { ...base, stage: 'consulting' as const, last_called_at: daysAgo(1), next_follow_up_at: at(2) }
    expect(followUpStatus(p, NOW, 'America/Chicago').reason).toBe('follow_up_today')
    expect(followUpStatus(p, NOW, 'Asia/Ho_Chi_Minh').reason).toBe('scheduled')
  })
})
