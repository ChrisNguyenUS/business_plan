import { isValidReceiptNumber } from '@/lib/utils'
import { isUuid, parseDeadline, parseFee, type FieldReader } from '@/lib/jobs/validation'
import type { Result } from '@/lib/jobs/types'
import { APPLICANT_STATUSES, normalizePassportNumber, PASSPORT_RE, type ApplicantStatus } from './family'
import { isEb3Category, isEb3Path, type Eb3Category, type Eb3Path } from './stages'

export const MAX_NOTE_LENGTH = 5000
export const PAYMENT_METHODS = ['cash', 'check', 'card', 'zelle', 'bank_transfer'] as const
export type PaymentMethod = (typeof PAYMENT_METHODS)[number]

export const FIELD_GROUPS = ['dates', 'employer', 'fees', 'job', 'perm', 'uscis', 'nvc', 'consular'] as const
export type FieldGroup = (typeof FIELD_GROUPS)[number]
export type FieldPatch = Record<string, string | number | null>

export interface NewEb3CaseInput {
  clientId: string
  path: Eb3Path
  visaCategory: Eb3Category
}
export interface NoteInput {
  body: string
  clientVisible: boolean
}
export interface DependentInput {
  firstName: string
  middleName: string | null
  lastName: string
  relation: 'spouse' | 'child'
  dateOfBirth: string | null
  countryOfBirth: string | null
  citizenshipCountry: string | null
  passportNumber: string | null
  passportExpiresOn: string | null
  applicantStatus: ApplicantStatus
  clientNote: string | null
  internalNote: string | null
}
export interface PaymentInput {
  amount: number
  paymentDate: string
  method: PaymentMethod
  milestoneLabel: string | null
}

const fail = (error: string): { ok: false; error: string } => ({ ok: false, error })
const text = (form: FieldReader, name: string) => {
  const value = form.get(name)
  return typeof value === 'string' ? value : ''
}

export function isFieldGroup(value: unknown): value is FieldGroup {
  return typeof value === 'string' && (FIELD_GROUPS as readonly string[]).includes(value)
}

/** Blank → null. Reuses the Jobs fee rules, so "1.500" is refused, not $1.50. */
function parseMoney(raw: string, label: string): Result<number | null> {
  if (raw.trim() === '') return { ok: true, value: null }
  const parsed = parseFee(raw)
  if (parsed.ok) return parsed
  return fail(`${label} must be a dollar amount like 1500 or 1,500.50 (at most $99,999,999.99).`)
}

function parseDate(raw: string, label: string): Result<string | null> {
  const parsed = parseDeadline(raw)
  return parsed.ok ? parsed : fail(`${label} must be a real date.`)
}

function parseText(raw: string, label: string, max: number): Result<string | null> {
  const value = raw.trim()
  if (value === '') return { ok: true, value: null }
  if (value.length > max) return fail(`${label} is too long (at most ${max} characters).`)
  return { ok: true, value }
}

function parseReceipt(raw: string, label: string): Result<string | null> {
  const value = raw.replace(/\s+/g, '').toUpperCase()
  if (value === '') return { ok: true, value: null }
  if (!isValidReceiptNumber(value)) return fail(`${label} must look like IOE0912345678 (3 letters, 10 digits).`)
  return { ok: true, value }
}

function parseWageUnit(raw: string): Result<string | null> {
  const value = raw.trim()
  if (value === '') return { ok: true, value: null }
  if (value === 'hour' || value === 'year') return { ok: true, value }
  return fail('Wage unit must be per hour or per year.')
}

function parseHours(raw: string): Result<number | null> {
  const value = raw.trim()
  if (value === '') return { ok: true, value: null }
  if (!/^\d{1,3}(\.\d{1,2})?$/.test(value)) return fail('Hours per week must be a number like 40 or 37.5.')
  const hours = Number(value)
  if (hours <= 0 || hours > 168) return fail('Hours per week must be more than 0 and at most 168.')
  return { ok: true, value: hours }
}

function collect(entries: Array<[string, Result<string | number | null>]>): Result<FieldPatch> {
  const patch: FieldPatch = {}
  for (const [key, result] of entries) {
    if (!result.ok) return result
    patch[key] = result.value
  }
  return { ok: true, value: patch }
}

/** One card of the record page; every field of the group is written, blanks as null. */
export function parseFieldGroup(group: FieldGroup, form: FieldReader): Result<FieldPatch> {
  if (group === 'dates') {
    return collect([
      ['priority_date', parseDate(text(form, 'priority_date'), 'Priority date')],
      ['perm_filed_on', parseDate(text(form, 'perm_filed_on'), 'PERM filed')],
      ['perm_approved_on', parseDate(text(form, 'perm_approved_on'), 'PERM approved')],
      ['i140_receipt', parseReceipt(text(form, 'i140_receipt'), 'I-140 receipt')],
      ['i140_filed_on', parseDate(text(form, 'i140_filed_on'), 'I-140 filed')],
      ['i140_approved_on', parseDate(text(form, 'i140_approved_on'), 'I-140 approved')],
      ['i485_receipt', parseReceipt(text(form, 'i485_receipt'), 'I-485 receipt')],
      ['nvc_case_number', parseText(text(form, 'nvc_case_number'), 'NVC case number', 40)],
    ])
  }
  if (group === 'employer') {
    const result = collect([
      ['employer_name', parseText(text(form, 'employer_name'), 'Company', 200)],
      ['job_title', parseText(text(form, 'job_title'), 'Position', 200)],
      ['wage_amount', parseMoney(text(form, 'wage_amount'), 'Wage')],
      ['wage_unit', parseWageUnit(text(form, 'wage_unit'))],
    ])
    if (result.ok && result.value.wage_amount !== null && result.value.wage_unit === null) {
      return fail('Choose per hour or per year for the wage.')
    }
    return result
  }
  if (group === 'job') {
    return collect([
      ['employer_address', parseText(text(form, 'employer_address'), 'Address', 200)],
      ['employer_city', parseText(text(form, 'employer_city'), 'City', 100)],
      ['employer_state', parseText(text(form, 'employer_state'), 'State', 60)],
      ['employer_zip', parseText(text(form, 'employer_zip'), 'ZIP', 20)],
      ['work_location', parseText(text(form, 'work_location'), 'Work location', 200)],
      ['work_schedule', parseText(text(form, 'work_schedule'), 'Work schedule', 100)],
      ['hours_per_week', parseHours(text(form, 'hours_per_week'))],
      ['soc_code', parseText(text(form, 'soc_code'), 'SOC code', 20)],
      ['job_description', parseText(text(form, 'job_description'), 'Job description', 5000)],
      ['employer_matched_on', parseDate(text(form, 'employer_matched_on'), 'Employer matched')],
    ])
  }
  if (group === 'perm') {
    return collect([
      ['perm_case_number', parseText(text(form, 'perm_case_number'), 'PERM case number', 40)],
      ['eta9089_filed_on', parseDate(text(form, 'eta9089_filed_on'), 'ETA-9089 filed')],
      ['perm_expires_on', parseDate(text(form, 'perm_expires_on'), 'PERM expires')],
      ['perm_status', parseText(text(form, 'perm_status'), 'PERM status', 200)],
    ])
  }
  if (group === 'uscis') {
    return collect([
      ['uscis_status', parseText(text(form, 'uscis_status'), 'USCIS status', 200)],
      ['i140_notice_on', parseDate(text(form, 'i140_notice_on'), 'Notice date')],
    ])
  }
  if (group === 'nvc') {
    return collect([
      ['nvc_created_on', parseDate(text(form, 'nvc_created_on'), 'NVC case created')],
      ['nvc_invoice_id', parseText(text(form, 'nvc_invoice_id'), 'Invoice ID', 40)],
      ['ds260_status', parseText(text(form, 'ds260_status'), 'DS-260 status', 200)],
      ['dq_on', parseDate(text(form, 'dq_on'), 'Documentarily qualified')],
    ])
  }
  if (group === 'consular') {
    return collect([
      ['embassy', parseText(text(form, 'embassy'), 'Embassy / consulate', 120)],
      ['interview_on', parseDate(text(form, 'interview_on'), 'Interview date')],
      ['interview_status', parseText(text(form, 'interview_status'), 'Interview status', 200)],
      ['visa_issued_on', parseDate(text(form, 'visa_issued_on'), 'Visa issued')],
    ])
  }
  return collect([['fee_total', parseMoney(text(form, 'fee_total'), 'Total fee')]])
}

export function parseNewEb3Case(form: FieldReader): Result<NewEb3CaseInput> {
  const clientId = text(form, 'client_id')
  if (!isUuid(clientId)) return fail('Choose a client.')
  const path = text(form, 'path')
  if (!isEb3Path(path)) return fail('Choose a path.')
  const visaCategory = text(form, 'visa_category')
  if (!isEb3Category(visaCategory)) return fail('Choose an EB-3 category.')
  return { ok: true, value: { clientId, path, visaCategory } }
}

export function parseNote(form: FieldReader): Result<NoteInput> {
  const body = text(form, 'body').trim()
  if (body === '') return fail('Write a note first.')
  if (body.length > MAX_NOTE_LENGTH) return fail(`The note is too long (at most ${MAX_NOTE_LENGTH} characters).`)
  return { ok: true, value: { body, clientVisible: text(form, 'client_visible') === 'on' } }
}

function parseName(raw: string, label: string, required: boolean): Result<string | null> {
  const value = raw.trim()
  if (value === '') return required ? fail(`Enter a ${label.toLowerCase()}.`) : { ok: true, value: null }
  if (value.length > 60) return fail(`${label} is too long (at most 60 characters).`)
  return { ok: true, value }
}

export function parsePassportNumber(raw: string): Result<string | null> {
  const value = normalizePassportNumber(raw)
  if (value === '') return { ok: true, value: null }
  if (!PASSPORT_RE.test(value)) return fail('Passport number must be 5 to 20 letters or digits.')
  return { ok: true, value }
}

export function parseDependent(form: FieldReader): Result<DependentInput> {
  const firstName = parseName(text(form, 'first_name'), 'First name', true)
  if (!firstName.ok) return firstName
  const middleName = parseName(text(form, 'middle_name'), 'Middle name', false)
  if (!middleName.ok) return middleName
  const lastName = parseName(text(form, 'last_name'), 'Last name', true)
  if (!lastName.ok) return lastName
  const relation = text(form, 'relation')
  if (relation !== 'spouse' && relation !== 'child') return fail('Choose spouse or child.')
  const dateOfBirth = parseDate(text(form, 'date_of_birth'), 'Date of birth')
  if (!dateOfBirth.ok) return dateOfBirth
  const countryOfBirth = parseText(text(form, 'country_of_birth'), 'Country of birth', 80)
  if (!countryOfBirth.ok) return countryOfBirth
  const citizenshipCountry = parseText(text(form, 'citizenship_country'), 'Citizenship', 80)
  if (!citizenshipCountry.ok) return citizenshipCountry
  const passportNumber = parsePassportNumber(text(form, 'passport_number'))
  if (!passportNumber.ok) return passportNumber
  const passportExpiresOn = parseDate(text(form, 'passport_expires_on'), 'Passport expiry')
  if (!passportExpiresOn.ok) return passportExpiresOn
  const status = text(form, 'applicant_status') || 'included'
  if (!(APPLICANT_STATUSES as readonly string[]).includes(status)) return fail('Choose an applicant status.')
  const clientNote = parseText(text(form, 'client_note'), 'Note to client', 1000)
  if (!clientNote.ok) return clientNote
  const internalNote = parseText(text(form, 'internal_note'), 'Internal note', 2000)
  if (!internalNote.ok) return internalNote
  return {
    ok: true,
    value: {
      firstName: firstName.value as string,
      middleName: middleName.value,
      lastName: lastName.value as string,
      relation,
      dateOfBirth: dateOfBirth.value,
      countryOfBirth: countryOfBirth.value,
      citizenshipCountry: citizenshipCountry.value,
      passportNumber: passportNumber.value,
      passportExpiresOn: passportExpiresOn.value,
      applicantStatus: status as ApplicantStatus,
      clientNote: clientNote.value,
      internalNote: internalNote.value,
    },
  }
}

export function parsePayment(form: FieldReader): Result<PaymentInput> {
  const amount = parseMoney(text(form, 'amount'), 'Amount')
  if (!amount.ok) return amount
  if (amount.value === null || amount.value <= 0) return fail('Amount must be more than $0.')
  const paymentDate = parseDate(text(form, 'payment_date'), 'Payment date')
  if (!paymentDate.ok) return paymentDate
  if (paymentDate.value === null) return fail('Enter the payment date.')
  const method = text(form, 'method')
  if (!(PAYMENT_METHODS as readonly string[]).includes(method)) return fail('Choose how the client paid.')
  const milestoneLabel = parseText(text(form, 'milestone_label'), 'Note', 200)
  if (!milestoneLabel.ok) return milestoneLabel
  return {
    ok: true,
    value: {
      amount: amount.value,
      paymentDate: paymentDate.value,
      method: method as PaymentMethod,
      milestoneLabel: milestoneLabel.value,
    },
  }
}
