import {
  isFieldGroup,
  parseDependent,
  parseFieldGroup,
  parseNewEb3Case,
  parseNote,
  parsePayment,
} from '@/lib/eb3/validation'

const form = (values: Record<string, string>) => ({ get: (name: string) => values[name] ?? null })
const CLIENT = '9c3d87fc-eeac-4f05-bafa-cda522c33549'

describe('parseFieldGroup', () => {
  it('turns blank date fields into nulls', () => {
    const result = parseFieldGroup('dates', form({ priority_date: '2024-03-15' }))
    expect(result).toEqual({
      ok: true,
      value: {
        priority_date: '2024-03-15',
        perm_filed_on: null,
        perm_approved_on: null,
        i140_receipt: null,
        i140_filed_on: null,
        i140_approved_on: null,
        i485_receipt: null,
        nvc_case_number: null,
      },
    })
  })

  it('names the bad date', () => {
    expect(parseFieldGroup('dates', form({ perm_filed_on: '2026-02-30' }))).toEqual({
      ok: false,
      error: 'PERM filed must be a real date.',
    })
  })

  it('normalises receipt numbers and refuses malformed ones', () => {
    const ok = parseFieldGroup('dates', form({ i140_receipt: ' ioe 0912345678 ' }))
    expect(ok.ok && ok.value.i140_receipt).toBe('IOE0912345678')
    expect(parseFieldGroup('dates', form({ i485_receipt: 'IOE123' }))).toEqual({
      ok: false,
      error: 'I-485 receipt must look like IOE0912345678 (3 letters, 10 digits).',
    })
  })

  it('needs a unit when a wage is given', () => {
    expect(parseFieldGroup('employer', form({ wage_amount: '17.50' }))).toEqual({
      ok: false,
      error: 'Choose per hour or per year for the wage.',
    })
    const ok = parseFieldGroup('employer', form({ employer_name: ' Acme Poultry ', wage_amount: '$17.50', wage_unit: 'hour' }))
    expect(ok).toEqual({
      ok: true,
      value: { employer_name: 'Acme Poultry', employer_state: null, job_title: null, wage_amount: 17.5, wage_unit: 'hour' },
    })
  })

  it('refuses money typed the Vietnamese way instead of reading it as $1.50', () => {
    expect(parseFieldGroup('fees', form({ fee_total: '1.500' }))).toEqual({
      ok: false,
      error: 'Total fee must be a dollar amount like 1500 or 1,500.50 (at most $99,999,999.99).',
    })
    expect(parseFieldGroup('fees', form({ fee_total: '12,500' }))).toEqual({ ok: true, value: { fee_total: 12500 } })
    expect(parseFieldGroup('fees', form({ fee_total: '' }))).toEqual({ ok: true, value: { fee_total: null } })
  })

  it('knows its groups', () => {
    expect(isFieldGroup('fees')).toBe(true)
    expect(isFieldGroup('stage')).toBe(false)
  })
})

describe('parseNewEb3Case', () => {
  it('needs a real client, path and category', () => {
    expect(parseNewEb3Case(form({ client_id: 'x', path: 'vn_consular', visa_category: 'EB3_OW' }))).toEqual({ ok: false, error: 'Choose a client.' })
    expect(parseNewEb3Case(form({ client_id: CLIENT, path: 'nope', visa_category: 'EB3_OW' }))).toEqual({ ok: false, error: 'Choose a path.' })
    expect(parseNewEb3Case(form({ client_id: CLIENT, path: 'us_aos', visa_category: 'EB2' }))).toEqual({ ok: false, error: 'Choose an EB-3 category.' })
    expect(parseNewEb3Case(form({ client_id: CLIENT, path: 'us_aos', visa_category: 'EB3' }))).toEqual({
      ok: true,
      value: { clientId: CLIENT, path: 'us_aos', visaCategory: 'EB3' },
    })
  })
})

describe('parseNote', () => {
  it('refuses an empty note and reads the client checkbox', () => {
    expect(parseNote(form({ body: '   ' }))).toEqual({ ok: false, error: 'Write a note first.' })
    expect(parseNote(form({ body: ' Passport received ', client_visible: 'on' }))).toEqual({
      ok: true,
      value: { body: 'Passport received', clientVisible: true },
    })
    expect(parseNote(form({ body: 'x' }))).toEqual({ ok: true, value: { body: 'x', clientVisible: false } })
  })
})

describe('parseDependent', () => {
  it('needs a name and a known relation', () => {
    expect(parseDependent(form({ full_name: '', relation: 'child' }))).toEqual({ ok: false, error: 'Enter a name.' })
    expect(parseDependent(form({ full_name: 'Bao', relation: 'cousin' }))).toEqual({ ok: false, error: 'Choose spouse or child.' })
    expect(parseDependent(form({ full_name: ' Bao ', relation: 'child', date_of_birth: '2015-06-01' }))).toEqual({
      ok: true,
      value: { fullName: 'Bao', relation: 'child', dateOfBirth: '2015-06-01' },
    })
  })
})

describe('parsePayment', () => {
  const good = { amount: '1,500', payment_date: '2026-12-01', method: 'zelle', milestone_label: 'Deposit' }

  it('accepts a normal payment', () => {
    expect(parsePayment(form(good))).toEqual({
      ok: true,
      value: { amount: 1500, paymentDate: '2026-12-01', method: 'zelle', milestoneLabel: 'Deposit' },
    })
  })

  it('refuses zero, a missing date and an unknown method', () => {
    expect(parsePayment(form({ ...good, amount: '0' }))).toEqual({ ok: false, error: 'Amount must be more than $0.' })
    expect(parsePayment(form({ ...good, amount: '' }))).toEqual({ ok: false, error: 'Amount must be more than $0.' })
    expect(parsePayment(form({ ...good, payment_date: '' }))).toEqual({ ok: false, error: 'Enter the payment date.' })
    expect(parsePayment(form({ ...good, method: 'venmo' }))).toEqual({ ok: false, error: 'Choose how the client paid.' })
  })
})
