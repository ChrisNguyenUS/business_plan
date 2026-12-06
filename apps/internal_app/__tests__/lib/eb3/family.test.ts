import { ageOn, isComplete, missingFields, normalizePassportNumber, passportState, PASSPORT_RE, type FamilyFacts } from '@/lib/eb3/family'

const TODAY = '2026-12-06'
const full: FamilyFacts = {
  first_name: 'Lan', last_name: 'Nguyen', date_of_birth: '1988-03-10',
  citizenship_country: 'Vietnam', passport_number: 'C1234567', passport_expires_on: '2030-01-01',
}

describe('ageOn', () => {
  it('counts whole years and waits for the birthday', () => {
    expect(ageOn('1988-03-10', TODAY)).toBe(38)
    expect(ageOn('1988-12-06', TODAY)).toBe(38)
    expect(ageOn('1988-12-07', TODAY)).toBe(37)
    expect(ageOn('2026-12-06', TODAY)).toBe(0)
  })
  it('returns null for a missing, malformed or future date', () => {
    expect(ageOn(null, TODAY)).toBeNull()
    expect(ageOn('1988-13-40', TODAY)).toBeNull()
    expect(ageOn('not a date', TODAY)).toBeNull()
    expect(ageOn('2027-01-01', TODAY)).toBeNull()
  })
  it('handles 29 February', () => {
    expect(ageOn('2012-02-29', '2026-02-28')).toBe(13)
    expect(ageOn('2012-02-29', '2026-03-01')).toBe(14)
  })
})

describe('passportState', () => {
  it('is missing without a date', () => expect(passportState(null, TODAY)).toBe('missing'))
  it('is expired before today', () => expect(passportState('2026-12-05', TODAY)).toBe('expired'))
  it('is expiring inside six months, ok from six months on', () => {
    expect(passportState('2026-12-06', TODAY)).toBe('expiring')
    expect(passportState('2027-06-05', TODAY)).toBe('expiring')
    expect(passportState('2027-06-06', TODAY)).toBe('ok')
  })
  it('clamps month ends (Aug 31 + 6 months = Feb 28)', () => {
    expect(passportState('2027-02-27', '2026-08-31')).toBe('expiring')
    expect(passportState('2027-02-28', '2026-08-31')).toBe('ok')
  })
})

describe('missingFields / isComplete', () => {
  it('is complete with everything and a valid passport', () => {
    expect(missingFields(full, TODAY)).toEqual([])
    expect(isComplete(full, TODAY)).toBe(true)
  })
  it('lists what is missing in a fixed order, blank strings count as missing', () => {
    expect(missingFields({ ...full, citizenship_country: ' ', passport_number: null, date_of_birth: null }, TODAY))
      .toEqual(['date_of_birth', 'citizenship_country', 'passport_number'])
  })
  it('treats an expired passport as a missing expiry date; an expiring one is still complete', () => {
    expect(missingFields({ ...full, passport_expires_on: '2026-01-01' }, TODAY)).toEqual(['passport_expires_on'])
    expect(isComplete({ ...full, passport_expires_on: '2027-01-01' }, TODAY)).toBe(true)
  })
})

describe('normalizePassportNumber', () => {
  it('upper-cases and removes spaces and hyphens', () => {
    expect(normalizePassportNumber(' c 123-4567 ')).toBe('C1234567')
    expect(PASSPORT_RE.test('C1234567')).toBe(true)
  })
  it('leaves bad lengths for the caller to refuse', () => {
    expect(PASSPORT_RE.test(normalizePassportNumber('C123'))).toBe(false)
    expect(PASSPORT_RE.test(normalizePassportNumber('A'.repeat(21)))).toBe(false)
  })
})
