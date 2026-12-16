import { vi } from '@/i18n/vi'
import { cardToForm, toCard, type AssistantCard } from '@/lib/ai/cards'
import type { Prospect } from '@/lib/crm/types'

const now = new Date('2026-12-16T18:00:00Z')
const newId = () => 'c1'
const UUID = '11111111-1111-4111-8111-111111111111'
const vals = (c: AssistantCard) => Object.fromEntries(c.fields.map((f) => [f.key, f.value]))
const field = (c: AssistantCard, k: string) => c.fields.find((f) => f.key === k)!

describe('toCard create_prospect', () => {
  it('builds clean fields and the form the action reads', () => {
    const c = toCard('create_prospect', { full_name: 'Chị Lan', phone: '0912 345 678', children_ages: [15, 19], has_spouse: true, source: 'fb_ads' }, newId, now)!
    expect(c.fields.filter((f) => f.value !== '')).toHaveLength(5)
    expect(c.fields.some((f) => f.flag)).toBe(false)
    const r = cardToForm('create_prospect', vals(c), now)
    if (!r.ok) throw new Error('expected ok')
    expect(r.form.get('children_ages')).toBe('15, 19')
    expect(r.form.get('has_spouse')).toBe('on')
  })
  it('keeps a missing name as a required blank field', () => {
    const c = toCard('create_prospect', { phone: '0912345678' }, newId, now)!
    expect(field(c, 'full_name')).toMatchObject({ required: true, value: '' })
    const r = cardToForm('create_prospect', vals(c), now)
    expect(r.ok === false && r.fieldErrors?.full_name).toBe(vi.errors.required)
  })
  it('flags a source outside the list', () => {
    const c = toCard('create_prospect', { full_name: 'A', source: 'facebook' }, newId, now)!
    expect(field(c, 'source')).toMatchObject({ flag: 'invalid', raw: 'facebook', value: '' })
  })
})

describe('update_prospect', () => {
  it('returns null for a bad id or no fields', () => {
    expect(toCard('update_prospect', { prospect_id: 'not-a-uuid', fields: { phone: '1' } }, newId, now)).toBeNull()
    expect(toCard('update_prospect', { prospect_id: UUID, fields: {} }, newId, now)).toBeNull()
  })
  it('makes cards only of the given fields and does not demand a name', () => {
    const c = toCard('update_prospect', { prospect_id: UUID, fields: { phone: '0912345678' } }, newId, now)!
    expect(c.prospectId).toBe(UUID)
    expect(c.fields.map((f) => f.key)).toEqual(['phone'])
    expect(c.fields[0].flag).toBeUndefined()
  })
  it('flags a bad value on the card', () => {
    const c = toCard('update_prospect', { prospect_id: UUID, fields: { phone: 'abc' } }, newId, now)!
    expect(field(c, 'phone')).toMatchObject({ flag: 'invalid', raw: 'abc', value: '' })
  })
  const current = { full_name: 'A', phone: '1', email: null, facebook_name: null, facebook_url: null, birth_year: null, city: null, state_region: null, residence: null, has_spouse: true, children_ages: [3], source: null, source_detail: null, owner_id: UUID, notes: null } as unknown as Prospect
  it('overlays the card on the stored prospect', () => {
    const r = cardToForm('update_prospect', { phone: '7654321' }, now, { ...current, phone: '1234567' })
    if (!r.ok) throw new Error(JSON.stringify(r))
    expect(r.form.get('full_name')).toBe('A')
    expect(r.form.get('phone')).toBe('7654321')
    expect(r.form.get('children_ages')).toBe('3')
    expect(r.form.get('has_spouse')).toBe('on')
    expect(r.form.has('owner_id')).toBe(false)
  })
  it('reports nothingToChange when nothing differs', () => {
    const r = cardToForm('update_prospect', { phone: '1234567' }, now, { ...current, phone: '1234567' })
    expect(r).toEqual({ ok: false, error: vi.ai.nothingToChange })
  })
})

describe('log_interaction', () => {
  const log = (extra: Record<string, unknown>) => toCard('log_interaction', { prospect_id: UUID, channel: 'zalo', ...extra }, newId, now)!
  it('defaults outcome and splits topics', () => {
    const c = log({ topics: ['cost', 'wait_time'], next_follow_up_on: '2026-12-18', stage: 'hot' })
    expect(field(c, 'outcome').value).toBe('reached')
    expect(c.fields.some((f) => f.flag)).toBe(false)
    const r = cardToForm('log_interaction', vals(c), now)
    if (!r.ok) throw new Error('expected ok')
    expect(r.form.getAll('topics')).toEqual(['cost', 'wait_time'])
  })
  it('converts Chicago wall time to ISO', () => {
    const c = log({ occurred_at: '2026-12-16T10:30' })
    const r = cardToForm('log_interaction', vals(c), now)
    if (!r.ok) throw new Error('expected ok')
    expect(r.form.get('occurred_at')).toBe('2026-12-16T16:30:00.000Z')
  })
  it('flags an unreadable time', () => {
    expect(field(log({ occurred_at: 'hôm qua' }), 'occurred_at')).toMatchObject({ flag: 'invalid', raw: 'hôm qua', value: '' })
  })
  it('refuses stage signed', () => {
    expect(field(log({ stage: 'signed' }), 'stage')).toMatchObject({ flag: 'invalid', error: vi.errors.useConvert })
  })
  it('flags a past follow-up date', () => {
    expect(field(log({ next_follow_up_on: '2026-12-01' }), 'next_follow_up_on')).toMatchObject({ flag: 'invalid', error: vi.errors.followUpDate })
  })
  it('asks for a follow-up date on callback', () => {
    expect(field(log({ outcome: 'callback' }), 'next_follow_up_on')).toMatchObject({ flag: 'invalid', error: vi.errors.required })
  })
})
