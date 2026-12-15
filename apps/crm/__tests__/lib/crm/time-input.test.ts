import { isTimeMissing } from '@/lib/crm/time-input'

describe('isTimeMissing', () => {
  it('flags empty values', () => expect(isTimeMissing({ value: '' })).toBe(true))
  it('flags badInput even with empty value', () => expect(isTimeMissing({ value: '', validity: { badInput: true } })).toBe(true))
  it('flags badInput', () => expect(isTimeMissing({ value: '2026-12-15T10:00', validity: { badInput: true } })).toBe(true))
  it('accepts a filled value', () => expect(isTimeMissing({ value: '2026-12-15T10:00', validity: { badInput: false } })).toBe(false))
  it('ignores an absent field', () => expect(isTimeMissing(null)).toBe(false))
})
