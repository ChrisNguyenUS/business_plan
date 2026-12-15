import { nextActionNotes } from '@/lib/crm/next-action'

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
