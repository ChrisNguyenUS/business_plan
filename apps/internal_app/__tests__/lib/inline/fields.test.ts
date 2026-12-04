import { isClientField, isEb3Field, parseField } from '@/lib/inline/fields'

const ok = (value: string | null) => ({ ok: true, value })
const no = (error: string) => ({ ok: false, error })

it('treats blank as clear for every field', () => {
  for (const field of ['phone', 'email', 'a_number', 'employer_name', 'priority_date', 'receipt_number'] as const) {
    expect(parseField(field, '   ')).toEqual(ok(null))
  }
})

it('checks phone numbers', () => {
  expect(parseField('phone', ' +1 (832) 555-0101 ')).toEqual(ok('+1 (832) 555-0101'))
  expect(parseField('phone', '832.555.0101')).toEqual(ok('832.555.0101'))
  expect(parseField('phone', 'call me')).toEqual(no('Phone can only have digits, spaces and + ( ) - .'))
  expect(parseField('phone', '555-01')).toEqual(no('Phone needs at least 7 digits.'))
  expect(parseField('phone', '1'.repeat(31))).toEqual(no('Phone is too long (at most 30 characters).'))
})

it('checks and lower-cases email', () => {
  expect(parseField('email', ' An.Nguyen@Example.COM ')).toEqual(ok('an.nguyen@example.com'))
  expect(parseField('email', 'an@example')).toEqual(no('Email looks invalid.'))
  expect(parseField('email', `${'a'.repeat(250)}@x.com`)).toEqual(no('Email looks invalid.'))
})

it('normalizes the A-Number and adds a missing A', () => {
  expect(parseField('a_number', '123456789')).toEqual(ok('A123456789'))
  expect(parseField('a_number', 'a-123-456-78')).toEqual(ok('A12345678'))
  expect(parseField('a_number', 'A# 123 456 789')).toEqual(ok('A123456789'))
  expect(parseField('a_number', '123')).toEqual(no('A-Number must look like A123456789 (A and 8–9 digits).'))
  expect(parseField('a_number', 'B123456789')).toEqual(no('A-Number must look like A123456789 (A and 8–9 digits).'))
})

it('checks employer length', () => {
  expect(parseField('employer_name', '  Golden Farms LLC ')).toEqual(ok('Golden Farms LLC'))
  expect(parseField('employer_name', 'x'.repeat(121))).toEqual(no('Employer is too long (at most 120 characters).'))
})

it('checks the priority date', () => {
  expect(parseField('priority_date', '2026-01-31')).toEqual(ok('2026-01-31'))
  expect(parseField('priority_date', '2026-02-30')).toEqual(no('Priority date must be a real date (YYYY-MM-DD).'))
})

it('normalizes receipt numbers', () => {
  expect(parseField('receipt_number', ' ioe 0912345678 ')).toEqual(ok('IOE0912345678'))
  expect(parseField('receipt_number', 'IOE123')).toEqual(no('Receipt # must look like IOE0912345678 (3 letters, 10 digits).'))
})

it('knows which fields each table allows', () => {
  expect(isClientField('phone')).toBe(true)
  expect(isClientField('ssn')).toBe(false)
  expect(isEb3Field('priority_date')).toBe(true)
  expect(isEb3Field('fee_total')).toBe(false)
})
