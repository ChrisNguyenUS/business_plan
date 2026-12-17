// apps/crm/__tests__/lib/crm/tz.test.ts
import { formatDate, formatDayLong, formatShort, formatTime, fromZoneInput, quickFollowUp, zoneDay, zoneInputValue } from '@/lib/crm/tz'

const VN = 'Asia/Ho_Chi_Minh'
const CHI = 'America/Chicago'

describe('formatting in a zone', () => {
  const iso = '2026-12-15T05:30:00Z' // 23:30 on the 14th in Chicago, 12:30 on the 15th in Vietnam
  it('formats short, date and time per zone', () => {
    expect(formatShort(iso, CHI)).toBe('14/12 23:30')
    expect(formatShort(iso, VN)).toBe('15/12 12:30')
    expect(formatDate(iso, VN)).toBe('15/12/2026')
    expect(formatTime(iso, CHI)).toBe('23:30')
  })
  it('writes the long day with the zone name', () => {
    expect(formatDayLong(new Date('2026-01-14T18:00:00Z'), CHI)).toBe('Thứ Tư, 14/01/2026')
    expect(formatDayLong(new Date('2026-01-14T18:00:00Z'), VN)).toBe('Thứ Năm, 15/01/2026')
  })
  it('counts calendar days in the zone', () => {
    expect(zoneDay(new Date(iso), VN) - zoneDay(new Date(iso), CHI)).toBe(1)
  })
})

describe('datetime inputs in a zone', () => {
  it('round-trips in Vietnam (UTC+7, no DST)', () => {
    expect(zoneInputValue(new Date('2026-12-15T05:30:00Z'), VN)).toBe('2026-12-15T12:30')
    expect(fromZoneInput('2026-12-15T12:30', VN)).toBe('2026-12-15T05:30:00.000Z')
  })
  it('handles Chicago DST like the old helper', () => {
    expect(fromZoneInput('2026-07-01T10:00', CHI)).toBe('2026-07-01T15:00:00.000Z')
    expect(fromZoneInput('2026-12-15T10:00', CHI)).toBe('2026-12-15T16:00:00.000Z')
  })
  it.each(['', '2026-02-30T10:00', '2026-12-15T24:00'])('rejects %p', (bad) => {
    expect(fromZoneInput(bad, VN)).toBeNull()
  })
})

describe('quickFollowUp', () => {
  const now = new Date('2026-12-16T20:15:00Z') // 14:15 Chicago, 03:15 next day in Vietnam
  it('2 hours later is exact', () => {
    expect(quickFollowUp('2h', now, CHI)).toBe('2026-12-16T22:15:00.000Z')
  })
  it('tomorrow, 3 days and 1 week land at 09:00 in the user zone', () => {
    expect(quickFollowUp('tomorrow', now, CHI)).toBe('2026-12-17T15:00:00.000Z')
    expect(quickFollowUp('3d', now, CHI)).toBe('2026-12-19T15:00:00.000Z')
    expect(quickFollowUp('1w', now, CHI)).toBe('2026-12-23T15:00:00.000Z')
    expect(quickFollowUp('tomorrow', now, VN)).toBe('2026-12-18T02:00:00.000Z') // 09:00 on the 18th in Vietnam
  })
  it('day picks use the chosen time of day', () => {
    expect(quickFollowUp('tomorrow', now, CHI, '14:30')).toBe('2026-12-17T20:30:00.000Z')
    expect(quickFollowUp('3d', now, VN, '18:05')).toBe('2026-12-20T11:05:00.000Z')
  })
  it('an empty or bad time falls back to 09:00; 2h ignores it', () => {
    expect(quickFollowUp('tomorrow', now, CHI, '')).toBe('2026-12-17T15:00:00.000Z')
    expect(quickFollowUp('tomorrow', now, CHI, '25:00')).toBe('2026-12-17T15:00:00.000Z')
    expect(quickFollowUp('2h', now, CHI, '14:30')).toBe('2026-12-16T22:15:00.000Z')
  })
})
