// apps/crm/__tests__/lib/followup/view.test.ts
import { followUpView } from '@/lib/followup/view'
import { NOW, daysAgo, prospect } from '../crm/fixtures'

// NOW = 2026-12-15 10:00 in Chicago.
const TZ = 'America/Chicago'
const view = (over: Parameters<typeof prospect>[0]) => followUpView(prospect(over), NOW, TZ)

describe('followUpView', () => {
  it('shows a late follow-up as days overdue, and an earlier-today one by its time', () => {
    expect(view({ next_follow_up_at: '2026-12-13T16:00:00Z' })).toMatchObject({ category: 'overdue', text: 'Quá hạn 2 ngày' })
    expect(view({ next_follow_up_at: '2026-12-15T14:00:00Z' })).toMatchObject({ category: 'overdue', text: 'Quá hạn từ 08:00' })
  })
  it('shows today, tomorrow and later follow-ups with their time in the viewer zone', () => {
    expect(view({ next_follow_up_at: '2026-12-15T20:00:00Z' })).toMatchObject({ category: 'today', text: 'Hôm nay 14:00' })
    expect(view({ next_follow_up_at: '2026-12-16T20:00:00Z' })).toMatchObject({ category: 'scheduled', text: 'Ngày mai 14:00' })
    expect(view({ next_follow_up_at: '2026-12-20T15:00:00Z' })).toMatchObject({ category: 'scheduled', text: '20/12/2026 09:00' })
    // Same instant, two viewers: 20:00 tonight in Chicago is 09:00 tomorrow in Vietnam.
    const late = prospect({ next_follow_up_at: '2026-12-16T02:00:00Z' })
    expect(followUpView(late, NOW, TZ).text).toBe('Hôm nay 20:00')
    expect(followUpView(late, NOW, 'Asia/Ho_Chi_Minh').text).toBe('Ngày mai 09:00')
  })
  it('reads legacy date-only follow-ups as Chicago dates, without a time', () => {
    expect(view({ next_follow_up_on: '2026-12-15' })).toMatchObject({ category: 'today', text: 'Hôm nay' })
    expect(view({ next_follow_up_on: '2026-12-18' })).toMatchObject({ category: 'scheduled', text: '18/12/2026' })
    expect(view({ next_follow_up_on: '2026-12-12' })).toMatchObject({ category: 'overdue', text: 'Quá hạn 3 ngày' })
  })
  it('marks meetings: today, missed, and upcoming', () => {
    expect(view({ stage: 'appointment', appointment_at: '2026-12-15T21:00:00Z' })).toMatchObject({ category: 'today', text: 'Hẹn gặp · Hôm nay 15:00', appointment: true })
    expect(view({ stage: 'appointment', appointment_at: '2026-12-14T21:00:00Z', last_contacted_at: daysAgo(3) })).toMatchObject({ category: 'overdue', text: 'Hẹn gặp · Quá hạn 1 ngày' })
    expect(view({ stage: 'appointment', appointment_at: '2026-12-17T21:00:00Z', last_contacted_at: daysAgo(1) })).toMatchObject({ category: 'scheduled', appointment: true })
  })
  it('with nothing planned: gray when recent, amber / red by days without a talk', () => {
    expect(view({ stage: 'consulting', last_contacted_at: daysAgo(1) })).toMatchObject({ category: 'none', text: 'Chưa có lịch' })
    expect(view({ stage: 'consulting', last_contacted_at: daysAgo(6) })).toMatchObject({ category: 'today', text: 'Nên liên hệ hôm nay' })
    expect(view({ stage: 'consulting', last_contacted_at: daysAgo(12) })).toMatchObject({ category: 'overdue', text: '12 ngày chưa liên hệ' })
  })
  it('signed and lost are closed', () => {
    expect(view({ stage: 'lost' }).category).toBe('closed')
  })
})
