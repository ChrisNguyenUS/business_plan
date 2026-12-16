import { daysSinceContact } from '@/lib/crm/last-contact'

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
