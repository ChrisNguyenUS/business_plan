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
      value: { employer_name: 'Acme Poultry', job_title: null, wage_amount: 17.5, wage_unit: 'hour' },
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
  const good = {
    first_name: ' Bao ', middle_name: '', last_name: 'Tran', relation: 'child', date_of_birth: '2015-06-01',
    country_of_birth: 'Vietnam', citizenship_country: 'Vietnam', passport_number: 'c 123-4567',
    passport_expires_on: '2030-01-01', applicant_status: 'included', client_note: '', internal_note: ' check DOB ',
  }

  it('parses a full person and normalises the passport number', () => {
    expect(parseDependent(form(good))).toEqual({
      ok: true,
      value: {
        firstName: 'Bao', middleName: null, lastName: 'Tran', relation: 'child', dateOfBirth: '2015-06-01',
        countryOfBirth: 'Vietnam', citizenshipCountry: 'Vietnam', passportNumber: 'C1234567',
        passportExpiresOn: '2030-01-01', applicantStatus: 'included', clientNote: null, internalNote: 'check DOB',
      },
    })
  })

  it('needs first and last name and a known relation and status', () => {
    expect(parseDependent(form({ ...good, first_name: ' ' }))).toEqual({ ok: false, error: 'Enter a first name.' })
    expect(parseDependent(form({ ...good, last_name: '' }))).toEqual({ ok: false, error: 'Enter a last name.' })
    expect(parseDependent(form({ ...good, relation: 'cousin' }))).toEqual({ ok: false, error: 'Choose spouse or child.' })
    expect(parseDependent(form({ ...good, applicant_status: 'maybe' }))).toEqual({ ok: false, error: 'Choose an applicant status.' })
  })

  it('defaults a missing applicant status to included', () => {
    const rest: Record<string, string> = { ...good }
    delete rest.applicant_status
    const result = parseDependent(form(rest))
    expect(result.ok && result.value.applicantStatus).toBe('included')
  })

  it('refuses long names, bad passports and bad dates with readable messages', () => {
    expect(parseDependent(form({ ...good, first_name: 'x'.repeat(61) }))).toEqual({ ok: false, error: 'First name is too long (at most 60 characters).' })
    expect(parseDependent(form({ ...good, passport_number: 'C12' }))).toEqual({ ok: false, error: 'Passport number must be 5 to 20 letters or digits.' })
    expect(parseDependent(form({ ...good, passport_expires_on: '2030-02-31' }))).toEqual({ ok: false, error: 'Passport expiry must be a real date.' })
    expect(parseDependent(form({ ...good, client_note: 'x'.repeat(1001) }))).toEqual({ ok: false, error: 'Note to client is too long (at most 1000 characters).' })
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

  it('accepts a bank transfer', () => {
    const result = parsePayment(form({ ...good, method: 'bank_transfer' }))
    expect(result.ok && result.value.method).toBe('bank_transfer')
  })

  it('refuses zero, a missing date and an unknown method', () => {
    expect(parsePayment(form({ ...good, amount: '0' }))).toEqual({ ok: false, error: 'Amount must be more than $0.' })
    expect(parsePayment(form({ ...good, amount: '' }))).toEqual({ ok: false, error: 'Amount must be more than $0.' })
    expect(parsePayment(form({ ...good, payment_date: '' }))).toEqual({ ok: false, error: 'Enter the payment date.' })
    expect(parsePayment(form({ ...good, method: 'venmo' }))).toEqual({ ok: false, error: 'Choose how the client paid.' })
  })
})
