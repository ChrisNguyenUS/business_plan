// apps/crm/__tests__/lib/crm/phone.test.ts
import { normalizePhone, telHref } from '@/lib/crm/phone'

describe('normalizePhone', () => {
  it('keeps digits only, like the generated phone_normalized column', () => {
    expect(normalizePhone('(713) 555-0100')).toBe('7135550100')
    expect(normalizePhone('+84 912 345 678')).toBe('84912345678')
  })
  it('is null when there are no digits', () => {
    expect(normalizePhone('')).toBeNull()
    expect(normalizePhone('  -- ')).toBeNull()
    expect(normalizePhone(null)).toBeNull()
  })
})

describe('telHref', () => {
  it('keeps a leading plus and the digits, nothing else', () => {
    expect(telHref('+84 912-345-678')).toBe('tel:+84912345678')
    expect(telHref('(713) 555-0100')).toBe('tel:7135550100')
  })
})
