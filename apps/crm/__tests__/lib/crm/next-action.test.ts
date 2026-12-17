import { nextActionNotes, todoLabel } from '@/lib/crm/next-action'

const a = '2026-12-10T10:00:00Z'
const b = '2026-12-12T10:00:00Z'

describe('nextActionNotes', () => {
  it('shows the attempt AND the older question', () => {
    expect(nextActionNotes({ last_attempt_at: b, last_contacted_at: a }, 'Phí bao nhiêu?')).toEqual({ attemptAt: b, question: 'Phí bao nhiêu?' })
  })
  it('hides the attempt when a real conversation is newer', () => {
    expect(nextActionNotes({ last_attempt_at: a, last_contacted_at: b }, null)).toEqual({ attemptAt: null, question: null })
  })
  it('shows the attempt when never reached', () => {
    expect(nextActionNotes({ last_attempt_at: a, last_contacted_at: null }, null).attemptAt).toBe(a)
  })
  it('no attempt at all', () => {
    expect(nextActionNotes({ last_attempt_at: null, last_contacted_at: null }, 'x').attemptAt).toBeNull()
  })
})

describe('todoLabel', () => {
  const follow = (reason: 'stale' | 'appointment_today' | 'follow_up_today') => ({ level: 'yellow' as const, days: 3, reason })
  const p = { owner_id: 'me', last_contacted_at: a }
  it("prefers the follow-up's own next step", () => {
    expect(todoLabel({ prospect: p, follow: follow('follow_up_today'), task: { next_action: ' Gửi bảng phí ' } })).toBe('Gửi bảng phí')
  })
  it('otherwise says why the row is in the queue', () => {
    expect(todoLabel({ prospect: p, follow: follow('appointment_today'), task: null })).toBe('Gặp khách theo lịch hẹn')
    expect(todoLabel({ prospect: { ...p, owner_id: null }, follow: follow('stale'), task: null })).toBe('Nhận khách và liên hệ lần đầu')
    expect(todoLabel({ prospect: { ...p, last_contacted_at: null }, follow: follow('stale'), task: null })).toBe('Liên hệ lần đầu')
    expect(todoLabel({ prospect: p, follow: follow('follow_up_today'), task: null })).toBe('Liên hệ lại theo lịch hẹn')
    expect(todoLabel({ prospect: p, follow: follow('stale'), task: null })).toBe('Liên hệ lại, đã lâu chưa nói chuyện')
  })
})
