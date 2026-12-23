// apps/crm/__tests__/lib/crm/today.test.ts
import { buildToday, toListSections, todayKpis } from '@/lib/crm/today'
import { ME, NOW, OTHER, daysAgo, prospect } from './fixtures'
import type { FollowUpTask } from '@/lib/crm/types'

describe('buildToday', () => {
  const apptToday = prospect({ stage: 'appointment', appointment_at: '2026-12-15T21:00:00Z', full_name: 'Hẹn' })
  const unclaimed = prospect({ stage: 'new', owner_id: null, created_at: daysAgo(2), full_name: 'Chưa nhận' })
  const red = prospect({ stage: 'hot', last_contacted_at: daysAgo(6), full_name: 'Đỏ 6' })
  const redOlder = prospect({ stage: 'consulting', last_contacted_at: daysAgo(12), full_name: 'Đỏ 12' })
  const yellow = prospect({ stage: 'consulting', last_contacted_at: daysAgo(5), full_name: 'Vàng' })
  const fine = prospect({ stage: 'consulting', last_contacted_at: daysAgo(1), full_name: 'Ổn' })
  const lost = prospect({ stage: 'lost', lost_reason: 'price', last_contacted_at: daysAgo(40) })
  const othersRed = prospect({ stage: 'hot', owner_id: OTHER, last_contacted_at: daysAgo(9), full_name: 'Đỏ của người khác' })
  const callToday = prospect({ stage: 'consulting', last_contacted_at: daysAgo(1), next_follow_up_on: '2026-12-15', full_name: 'Hẹn gọi hôm nay' })
  const callLate = prospect({ stage: 'consulting', last_contacted_at: daysAgo(1), next_follow_up_on: '2026-12-13', full_name: 'Quá hẹn gọi' })
  const callLater = prospect({ stage: 'consulting', last_contacted_at: daysAgo(20), next_follow_up_on: '2026-12-20', full_name: 'Hẹn tuần sau' })
  const all = [fine, yellow, red, lost, unclaimed, apptToday, redOlder, othersRed, callToday, callLate, callLater]

  it('is a work queue: appointments, unclaimed, overdue, due — nobody twice', () => {
    const s = buildToday(all, new Map([[red.id, 'Con 14 tuổi?']]), NOW, null)
    expect(s.appointments.map((r) => r.prospect.full_name)).toEqual(['Hẹn'])
    expect(s.unclaimed.map((r) => r.prospect.full_name)).toEqual(['Chưa nhận'])
    expect(s.overdue.map((r) => r.prospect.full_name)).toEqual(['Đỏ 12', 'Đỏ của người khác', 'Đỏ 6', 'Quá hẹn gọi'])
    expect(s.due.map((r) => r.prospect.full_name)).toEqual(['Vàng', 'Hẹn gọi hôm nay'])
    expect(s.overdue.find((r) => r.prospect.id === red.id)?.lastQuestion).toBe('Con 14 tuổi?')
  })

  it('a follow-up date later on keeps the prospect off the queue', () => {
    const s = buildToday(all, new Map(), NOW, null)
    const shown = [...s.appointments, ...s.unclaimed, ...s.overdue, ...s.due].map((r) => r.prospect.id)
    expect(shown).not.toContain(callLater.id)
  })

  it('"mine" keeps my prospects and unclaimed ones, drops other people’s', () => {
    const s = buildToday(all, new Map(), NOW, ME)
    expect(s.overdue.map((r) => r.prospect.full_name)).toEqual(['Đỏ 12', 'Đỏ 6', 'Quá hẹn gọi'])
    expect(s.unclaimed).toHaveLength(1)
  })

  it('is empty when everyone is fine or closed', () => {
    const s = buildToday([fine, lost], new Map(), NOW, null)
    expect(s).toEqual({ appointments: [], unclaimed: [], overdue: [], due: [] })
  })
})

describe('todayKpis', () => {
  const hot = prospect({ stage: 'hot', last_contacted_at: daysAgo(6) })
  const othersHot = prospect({ stage: 'hot', owner_id: OTHER, last_contacted_at: daysAgo(1) })
  const unclaimed = prospect({ stage: 'new', owner_id: null, created_at: daysAgo(2) })
  const callToday = prospect({ stage: 'consulting', last_contacted_at: daysAgo(1), next_follow_up_on: '2026-12-15' })
  const callLate = prospect({ stage: 'consulting', last_contacted_at: daysAgo(1), next_follow_up_on: '2026-12-13' })
  const appt = prospect({ stage: 'appointment', appointment_at: '2026-12-15T21:00:00Z' })
  const all = [hot, othersHot, unclaimed, callToday, callLate, appt]

  it('counts the queue, callbacks, appointments and open hot prospects', () => {
    const s = buildToday(all, new Map(), NOW, null)
    expect(todayKpis(s, all, null)).toEqual({ needsAction: 5, callBack: 2, appointments: 1, hot: 2 })
  })

  it('"Cần xử lý" equals the four tab counts added up', () => {
    const s = buildToday(all, new Map(), NOW, null)
    expect(todayKpis(s, all, null).needsAction).toBe(s.appointments.length + s.unclaimed.length + s.overdue.length + s.due.length)
  })

  it('hot follows the "mine" scope', () => {
    const s = buildToday(all, new Map(), NOW, ME)
    expect(todayKpis(s, all, ME).hot).toBe(1)
  })
})

describe('buildToday with follow-up tasks (041)', () => {
  const task = (prospectId: string, dueAt: string, assignedTo: string | null): FollowUpTask => ({
    id: `t-${prospectId}`, prospect_id: prospectId, due_at: dueAt, next_action: 'Gọi lại', assigned_to: assignedTo, status: 'open',
    source_interaction_id: null, created_by: null, created_at: daysAgo(1), closed_by: null, closed_at: null,
  })
  const later = prospect({ full_name: 'Chiều nay', last_contacted_at: daysAgo(1), next_follow_up_at: '2026-12-15T22:00:00Z' })
  const sooner = prospect({ full_name: 'Trưa nay', last_contacted_at: daysAgo(1), next_follow_up_at: '2026-12-15T18:00:00Z' })
  const handedToMe = prospect({ full_name: 'Giao cho tôi', owner_id: OTHER, last_contacted_at: daysAgo(1), next_follow_up_at: '2026-12-15T15:00:00Z' })
  const tasks = new Map([
    [later.id, task(later.id, '2026-12-15T22:00:00Z', ME)],
    [sooner.id, task(sooner.id, '2026-12-15T18:00:00Z', ME)],
    [handedToMe.id, task(handedToMe.id, '2026-12-15T15:00:00Z', ME)],
  ])

  it('orders today by time and carries the task on the row', () => {
    const s = buildToday([later, sooner], new Map(), NOW, null, { tasks })
    expect(s.due.map((r) => r.prospect.full_name)).toEqual(['Trưa nay', 'Chiều nay'])
    expect(s.due[0].task?.next_action).toBe('Gọi lại')
  })
  it('a passed time is overdue, and "mine" includes follow-ups assigned to me', () => {
    const s = buildToday([handedToMe], new Map(), NOW, ME, { tasks })
    expect(s.overdue.map((r) => r.prospect.full_name)).toEqual(['Giao cho tôi'])
  })
  it('overdue follow-ups are ordered by how late they are, not by last contact', () => {
    const late5d = prospect({ full_name: '5 ngày trễ', last_contacted_at: daysAgo(1), next_follow_up_at: daysAgo(5) })
    const late10m = prospect({ full_name: '10 phút trễ', last_contacted_at: daysAgo(20), next_follow_up_at: new Date(NOW.getTime() - 600_000).toISOString() })
    const m = new Map([
      [late5d.id, task(late5d.id, late5d.next_follow_up_at!, ME)],
      [late10m.id, task(late10m.id, late10m.next_follow_up_at!, ME)],
    ])
    expect(buildToday([late10m, late5d], new Map(), NOW, null, { tasks: m }).overdue.map((r) => r.prospect.full_name)).toEqual(['5 ngày trễ', '10 phút trễ'])
  })
})

describe('toListSections', () => {
  it('keeps every row and its order, with list columns only', () => {
    const a = prospect({ owner_id: null, notes: 'private', full_name: 'A' })
    const s = buildToday([a], new Map(), NOW, null)
    const out = toListSections(s)
    expect(out.unclaimed.map((r) => r.prospect.full_name)).toEqual(s.unclaimed.map((r) => r.prospect.full_name))
    expect(out.unclaimed[0].prospect).not.toHaveProperty('notes')
    expect(out.unclaimed[0].follow).toBe(s.unclaimed[0].follow)
  })
})
