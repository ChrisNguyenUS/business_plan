import { dateOrderFor, formatDate, formatDateShort } from '@/i18n/format'

describe('formatDate', () => {
  it('writes day first in Vietnamese', () => expect(formatDate('1990-03-04', 'vi')).toBe('04/03/1990'))
  it('writes month first in English', () => expect(formatDate('1990-03-04', 'en')).toBe('03/04/1990'))
  it('returns anything that is not an ISO date unchanged', () => {
    expect(formatDate('soon', 'vi')).toBe('soon')
    expect(formatDate('', 'en')).toBe('')
  })
  it('uses only the date part of a timestamp', () => expect(formatDate('1990-03-04T23:30:00Z', 'vi')).toBe('04/03/1990'))
})

describe('formatDateShort', () => {
  it('spells the month so it cannot be misread', () => {
    expect(formatDateShort('1990-03-04', 'en')).toBe('4 Mar 1990')
    expect(formatDateShort('1990-03-04', 'vi')).toBe('4 thg 3, 1990')
  })
  it('returns other text unchanged', () => expect(formatDateShort('x', 'vi')).toBe('x'))
})

describe('dateOrderFor', () => {
  it('reads typed dates day/month in Vietnamese and month/day in English', () => {
    expect(dateOrderFor('vi')).toBe('DMY')
    expect(dateOrderFor('en')).toBe('MDY')
  })
})
