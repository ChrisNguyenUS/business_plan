import { MAX_AUTO_CONTINUES, continueMessage, shouldAutoContinue, visibleTurns } from '@/lib/ai/assistant/continue'

const base = { remaining: 'mở hồ sơ EB-3', used: 0, cardStatuses: ['saved'], busy: false }

describe('shouldAutoContinue', () => {
  it('continues when steps are recorded and every card of the turn is saved', () => {
    expect(shouldAutoContinue(base)).toBe(true)
  })
  it('does not continue without recorded steps', () => {
    expect(shouldAutoContinue({ ...base, remaining: undefined })).toBe(false)
    expect(shouldAutoContinue({ ...base, remaining: '  ' })).toBe(false)
  })
  it('caps at 3 auto-continues per user message', () => {
    expect(MAX_AUTO_CONTINUES).toBe(3)
    expect(shouldAutoContinue({ ...base, used: 2 })).toBe(true)
    expect(shouldAutoContinue({ ...base, used: 3 })).toBe(false)
  })
  it('waits while another card of the turn is open, cancelled or failed, and while a call is running', () => {
    expect(shouldAutoContinue({ ...base, cardStatuses: ['saved', undefined] })).toBe(false)
    expect(shouldAutoContinue({ ...base, cardStatuses: ['saved', 'dismissed'] })).toBe(false)
    expect(shouldAutoContinue({ ...base, cardStatuses: ['saved', 'error'] })).toBe(false)
    expect(shouldAutoContinue({ ...base, busy: true })).toBe(false)
    expect(shouldAutoContinue({ ...base, cardStatuses: [] })).toBe(false)
  })
})

describe('hidden turns', () => {
  it('continueMessage carries the created record and the recorded steps', () => {
    const m = continueMessage('Created client John Doe (id abc).', 'open an EB-3 case')
    expect(m).toContain('Created client John Doe (id abc).')
    expect(m).toContain('open an EB-3 case')
    expect(m).toContain("'Xong.'")
  })
  it('visibleTurns drops hidden turns of either role', () => {
    const turns = [
      { id: '1', role: 'user', content: 'a' },
      { id: '2', role: 'assistant', content: 'b' },
      { id: '3', role: 'assistant', content: 'n', hidden: true },
      { id: '4', role: 'user', content: 'c', hidden: true },
    ]
    expect(visibleTurns(turns).map((t) => t.id)).toEqual(['1', '2'])
  })
})
