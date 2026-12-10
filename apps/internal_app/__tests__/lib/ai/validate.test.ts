import { CLIENT_AI_FIELDS, buildJsonSchema } from '@/lib/ai/fields'
import { validateProposals } from '@/lib/ai/validate'

const F = CLIENT_AI_FIELDS
const run = (raw: unknown, current: Record<string, string | null | undefined> = {}) =>
  validateProposals(F, raw, current)

it('never includes ssn or passport fields', () => {
  const keys = F.map((f) => f.key)
  expect(keys.some((k) => /ssn|passport/.test(k))).toBe(false)
})

it('builds a strict schema with every key nullable', () => {
  const s = buildJsonSchema(F)
  expect(s.additionalProperties).toBe(false)
  expect(s.required).toEqual(F.map((f) => f.key))
  expect(s.properties.phone.type).toEqual(['string', 'null'])
})

it('ignores non-objects, unknown keys, null and empty values', () => {
  expect(run('x').proposals).toEqual([])
  expect(run(null).proposals).toEqual([])
  expect(run({ ssn: '123', first_name: null, last_name: '  ' }).proposals).toEqual([])
})

it('marks new vs changed and omits equal values', () => {
  const r = run(
    { first_name: ' Lan ', last_name: 'Nguyen', country_of_birth: 'Vietnam' },
    { first_name: '', last_name: 'Tran', country_of_birth: 'vietnam' }
  )
  expect(r.proposals).toEqual([
    { field: 'first_name', label: 'First name', value: 'Lan', current: '', status: 'new' },
    { field: 'last_name', label: 'Last name', value: 'Nguyen', current: 'Tran', status: 'changed' },
  ])
})

it('normalizes phone, email and a_number via parseField', () => {
  const r = run({ phone: '(832) 555-0101', email: 'Lan@Example.COM', a_number: '123456789' })
  const byField = Object.fromEntries(r.proposals.map((p) => [p.field, p.value]))
  expect(byField).toEqual({ phone: '(832) 555-0101', email: 'lan@example.com', a_number: 'A123456789' })
})

it('puts invalid phone/email/a_number into unreadable with the raw text', () => {
  const r = run({ phone: 'abc', email: 'nope', a_number: '12' })
  expect(r.proposals).toEqual([])
  expect(r.unreadable.map((u) => [u.field, u.raw])).toEqual([
    ['a_number', '12'],
    ['phone', 'abc'],
    ['email', 'nope'],
  ])
})

it('accepts ISO dates and converts US dates', () => {
  expect(run({ date_of_birth: '1985-03-27' }).proposals[0]).toMatchObject({ value: '1985-03-27', status: 'new' })
  expect(run({ date_of_birth: '03/27/1985' }).proposals[0]).toMatchObject({ value: '1985-03-27', status: 'new' })
})

it('flags ambiguous US-style dates as check', () => {
  expect(run({ date_of_birth: '03/04/1985' }).proposals[0]).toMatchObject({ value: '1985-03-04', status: 'check' })
  expect(run({ date_of_birth: '05/05/1985' }).proposals[0]).toMatchObject({ status: 'new' })
})

it('rejects impossible dates', () => {
  const r = run({ date_of_birth: '1985-02-31' })
  expect(r.proposals).toEqual([])
  expect(r.unreadable[0]).toMatchObject({ field: 'date_of_birth', raw: '1985-02-31' })
})

it('accepts enum values case-insensitively and rejects others', () => {
  expect(run({ marital_status: 'Married' }).proposals[0]).toMatchObject({ value: 'married' })
  const r = run({ marital_status: 'complicated' })
  expect(r.proposals).toEqual([])
  expect(r.unreadable[0]).toMatchObject({ field: 'marital_status', raw: 'complicated' })
})

it('trims text and rejects over 120 chars', () => {
  const r = run({ address_street: 'x'.repeat(121) })
  expect(r.proposals).toEqual([])
  expect(r.unreadable[0].field).toBe('address_street')
})

it('ignores non-string values', () => {
  expect(run({ first_name: 5, phone: {} }).proposals).toEqual([])
})

describe('date order (staff language)', () => {
  const dob = (order?: 'DMY' | 'MDY', text = '3/4/1990') =>
    validateProposals(F, { date_of_birth: text }, {}, order).proposals.find((p) => p.field === 'date_of_birth')

  it('reads 3/4/1990 as March 4 by default and in English', () => {
    expect(dob()).toMatchObject({ value: '1990-03-04', status: 'check' })
    expect(dob('MDY')).toMatchObject({ value: '1990-03-04', status: 'check' })
  })
  it('reads 3/4/1990 as April 3 for Vietnamese staff, still flagged to check', () => {
    expect(dob('DMY')).toMatchObject({ value: '1990-04-03', status: 'check' })
  })
  it('a day above 12 is not ambiguous in either order', () => {
    expect(dob('DMY', '25/12/1990')).toMatchObject({ value: '1990-12-25', status: 'new' })
    expect(dob('MDY', '12/25/1990')).toMatchObject({ value: '1990-12-25', status: 'new' })
  })
  it('rejects a date that does not exist in the chosen order', () => {
    const r = validateProposals(F, { date_of_birth: '12/25/1990' }, {}, 'DMY')
    expect(r.proposals).toEqual([])
    expect(r.unreadable).toHaveLength(1)
  })
  it('ISO dates are the same in both orders', () => {
    expect(dob('DMY', '1990-03-04')).toMatchObject({ value: '1990-03-04', status: 'new' })
  })
})
