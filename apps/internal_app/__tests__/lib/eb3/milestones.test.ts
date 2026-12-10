import {
  FLAG_LABELS,
  describeMilestoneChange,
  milestoneStages,
  milestoneState,
  parseMilestone,
  type Eb3Milestone,
} from '@/lib/eb3/milestones'

const form = (values: Record<string, string>) => ({ get: (name: string) => values[name] ?? null })
const row = (over: Partial<Eb3Milestone>): Eb3Milestone => ({
  stage: 'dq', flag: null, completed_on: null, client_note: null, internal_note: null, updated_at: '2026-12-06T00:00:00Z', ...over,
})

describe('milestoneStages', () => {
  it('has 15 milestones on the consular path and 11 on the adjustment path, never waiting_pd', () => {
    expect(milestoneStages('vn_consular')).toHaveLength(15)
    expect(milestoneStages('us_aos')).toHaveLength(11)
    expect(milestoneStages('vn_consular')).not.toContain('waiting_pd')
    expect(milestoneStages('vn_consular').slice(0, 2)).toEqual(['screening', 'contract'])
  })
})

describe('milestoneState', () => {
  it('is done before the stage, current at it, upcoming after', () => {
    expect(milestoneState('vn_consular', 'perm_filed', 'contract')).toBe('done')
    expect(milestoneState('vn_consular', 'perm_filed', 'perm_filed')).toBe('done')
    expect(milestoneState('vn_consular', 'perm_filed', 'perm_approved')).toBe('current')
    expect(milestoneState('vn_consular', 'perm_filed', 'i140_filed')).toBe('upcoming')
  })
  it('treats waiting_pd as I-140 approved and done, and on hold as nothing reached', () => {
    expect(milestoneState('vn_consular', 'waiting_pd', 'i140_approved')).toBe('done')
    expect(milestoneState('vn_consular', 'waiting_pd', 'nvc')).toBe('upcoming')
    expect(milestoneState('vn_consular', 'on_hold', 'screening')).toBe('upcoming')
  })
})

describe('parseMilestone', () => {
  it('reads a full save, blanks as null', () => {
    expect(parseMilestone(form({ stage: 'dq', flag: 'waiting_government', completed_on: '', client_note: ' Waiting on NVC ', internal_note: '' }))).toEqual({
      ok: true,
      value: { stage: 'dq', flag: 'waiting_government', completedOn: null, clientNote: 'Waiting on NVC', internalNote: null },
    })
  })
  it.each([
    [{ stage: 'waiting_pd' }, 'Unknown milestone.'],
    [{ stage: 'nope' }, 'Unknown milestone.'],
    [{ stage: 'dq', flag: 'shrug' }, 'Unknown status.'],
    [{ stage: 'dq', completed_on: '2026-02-31' }, 'Completed date must be a real date.'],
    [{ stage: 'dq', client_note: 'x'.repeat(2001) }, 'The client note is too long (at most 2000 characters).'],
    [{ stage: 'dq', internal_note: 'x'.repeat(2001) }, 'The internal note is too long (at most 2000 characters).'],
  ])('refuses %o', (values, error) => {
    expect(parseMilestone(form(values as Record<string, string>))).toEqual({ ok: false, error })
  })
})

describe('describeMilestoneChange', () => {
  const next = { stage: 'dq' as const, flag: 'action_required' as const, completedOn: null, clientNote: 'Send the form', internalNote: 'SECRET' }
  it('names what changed and never repeats note text', () => {
    const text = describeMilestoneChange(null, next)
    expect(text).toBe(`status: ${FLAG_LABELS.action_required}, client note updated, internal note updated`)
    expect(text).not.toContain('SECRET')
    expect(text).not.toContain('Send the form')
  })
  it('is empty when nothing changed', () => {
    expect(describeMilestoneChange(row({ flag: 'action_required', client_note: 'Send the form', internal_note: 'SECRET' }), next)).toBe('')
  })
  it('says when something was cleared', () => {
    expect(describeMilestoneChange(row({ flag: 'on_hold', completed_on: '2026-12-01' }), { ...next, flag: null, completedOn: null, clientNote: null, internalNote: null })).toBe('status cleared, completed date cleared')
  })
})
