import { byNewestContact, byOldestContact, daysSinceContact, isColdLead, lastContactAt, lastContactView, temperatureOf } from '@/lib/crm/last-contact'

const none = { last_contacted_at: null, last_attempt_at: null, last_inbound_at: null }

describe('lastContactAt', () => {
  const old = '2026-12-01T10:00:00Z'
  const recent = '2026-12-10T10:00:00+00:00'
  it('is null with no message and no logged contact', () => expect(lastContactAt(none)).toBeNull())
  it('counts a customer inbox message on its own', () => expect(lastContactAt({ ...none, last_inbound_at: recent })).toBe(recent))
  it('counts a staff inbox reply on its own', () => expect(lastContactAt({ ...none, last_contacted_at: recent })).toBe(recent))
  it('counts a call nobody answered', () => expect(lastContactAt({ ...none, last_attempt_at: recent })).toBe(recent))
  it('takes the newest, whichever source it is', () => {
    expect(lastContactAt({ last_contacted_at: old, last_attempt_at: recent, last_inbound_at: old })).toBe(recent)
    expect(lastContactAt({ last_contacted_at: old, last_attempt_at: old, last_inbound_at: recent })).toBe(recent)
  })
})

describe('daysSinceContact', () => {
  const now = new Date('2026-12-15T18:00:00Z')
  it('is null when never contacted', () => expect(daysSinceContact(null, now)).toBeNull())
  it('is 0 for a talk today (Chicago)', () => expect(daysSinceContact('2026-12-15T15:00:00Z', now)).toBe(0))
  it('counts Chicago calendar days', () => expect(daysSinceContact('2026-12-12T20:00:00Z', now)).toBe(3))
  it('uses Chicago date, not UTC', () => expect(daysSinceContact('2026-12-15T02:00:00Z', now)).toBe(1))
  it('counts in the user zone when given', () => {
    // 07:00Z on the 15th is 01:00 on the 15th in Chicago but 23:00 on the 14th in Los Angeles
    expect(daysSinceContact('2026-12-15T07:00:00Z', now)).toBe(0)
    expect(daysSinceContact('2026-12-15T07:00:00Z', now, 'America/Los_Angeles')).toBe(1)
  })
})

describe('temperatureOf', () => {
  it.each([
    [null, 'never'], [0, 'active'], [3, 'active'], [4, 'attention'], [7, 'attention'],
    [8, 'cooling'], [10, 'cooling'], [11, 'cold'], [40, 'cold'],
  ] as const)('%s days → %s', (days, t) => expect(temperatureOf(days)).toBe(t))
})

describe('lastContactView', () => {
  const now = new Date('2026-12-15T18:00:00Z')
  const tz = 'America/Chicago'
  it('says "Chưa liên hệ" with no date when there was never a contact', () =>
    expect(lastContactView(null, now, tz)).toEqual({ days: null, temperature: 'never', relative: 'Chưa liên hệ', exact: null }))
  it('says "Hôm nay" with the exact time in the viewer zone', () =>
    expect(lastContactView('2026-12-15T16:30:00Z', now, tz)).toEqual({ days: 0, temperature: 'active', relative: 'Hôm nay', exact: '15/12/2026 10:30' }))
  it('says "Hôm qua", then "N ngày trước"', () => {
    expect(lastContactView('2026-12-14T16:30:00Z', now, tz).relative).toBe('Hôm qua')
    expect(lastContactView('2026-12-05T16:30:00Z', now, tz)).toMatchObject({ days: 10, temperature: 'cooling', relative: '10 ngày trước' })
  })
})

describe('isColdLead', () => {
  const now = new Date('2026-12-15T18:00:00Z')
  const tz = 'America/Chicago'
  it('is true only for open leads with a contact over 10 days ago', () => {
    expect(isColdLead({ ...none, stage: 'consulting', last_contacted_at: '2026-12-04T16:00:00Z' }, now, tz)).toBe(true)
    expect(isColdLead({ ...none, stage: 'consulting', last_contacted_at: '2026-12-05T16:00:00Z' }, now, tz)).toBe(false)
  })
  it('leaves out never-contacted and closed customers', () => {
    expect(isColdLead({ ...none, stage: 'new', last_contacted_at: null }, now, tz)).toBe(false)
    expect(isColdLead({ ...none, stage: 'lost', last_contacted_at: '2026-10-01T16:00:00Z' }, now, tz)).toBe(false)
    expect(isColdLead({ ...none, stage: 'signed', last_contacted_at: '2026-10-01T16:00:00Z' }, now, tz)).toBe(false)
  })
})

describe('byOldestContact', () => {
  it('puts never-contacted first, then oldest contact', () => {
    const rows = [
      { ...none, id: 'b', last_contacted_at: '2026-12-10T00:00:00Z' },
      { ...none, id: 'n', last_contacted_at: null },
      { ...none, id: 'a', last_contacted_at: '2026-11-01T00:00:00Z' },
    ]
    expect([...rows].sort(byOldestContact).map((r) => r.id)).toEqual(['n', 'a', 'b'])
  })
})

describe('byNewestContact', () => {
  it('puts the most recent contact first, never-contacted last', () => {
    const rows = [
      { ...none, id: 'a', last_contacted_at: '2026-11-01T00:00:00Z' },
      { ...none, id: 'n', last_contacted_at: null },
      { ...none, id: 't', last_contacted_at: '2026-12-18T15:00:00Z' },
      { ...none, id: 'b', last_contacted_at: '2026-12-10T00:00:00Z' },
    ]
    expect([...rows].sort(byNewestContact).map((r) => r.id)).toEqual(['t', 'b', 'a', 'n'])
  })
})
