// apps/crm/__tests__/lib/crm/format.test.ts
import { chicagoInputValue, formatChicagoDayLong, formatChicago, formatChicagoDate, fromChicagoInput } from '@/lib/crm/format'

describe('format', () => {
  it('writes the Today chip in Chicago time', () => {
    expect(formatChicagoDayLong(new Date('2026-01-14T18:00:00Z'))).toBe('Thứ Tư, 14/01/2026 (Chicago)')
  })
  it('shows Chicago wall time, day first', () => {
    expect(formatChicago('2026-12-15T05:30:00Z')).toBe('14/12 23:30')
    expect(formatChicagoDate('2026-12-15T05:30:00Z')).toBe('14/12/2026')
  })
})

describe('Chicago datetime inputs', () => {
  it('shows the Chicago wall time whatever the device zone', () => {
    expect(chicagoInputValue(new Date('2026-12-15T05:30:00Z'))).toBe('2026-12-14T23:30')
    expect(chicagoInputValue(new Date('2026-07-01T15:00:00Z'))).toBe('2026-07-01T10:00')
  })
  it.each([
    ['2026-12-15T10:00', '2026-12-15T16:00:00.000Z'], // CST, UTC-6
    ['2026-07-01T10:00', '2026-07-01T15:00:00.000Z'], // CDT, UTC-5
    ['2026-12-14T23:30', '2026-12-15T05:30:00.000Z'],
    ['2026-11-01T01:30', '2026-11-01T06:30:00.000Z'], // fall back: the first (CDT) 01:30
    ['2026-03-08T02:30', '2026-03-08T07:30:00.000Z'], // spring-forward gap: lands at 01:30 CST
  ])('reads %s as Chicago time', (input, iso) => {
    expect(fromChicagoInput(input)).toBe(iso)
  })
  it('round-trips', () => {
    const iso = '2026-12-18T21:00:00.000Z'
    expect(fromChicagoInput(chicagoInputValue(new Date(iso)))).toBe(iso)
  })
  it.each(['', '2026-02-30T10:00', '2026-12-15 10:00', '2026-12-15T24:00'])('rejects %p', (bad) => {
    expect(fromChicagoInput(bad)).toBeNull()
  })
})
