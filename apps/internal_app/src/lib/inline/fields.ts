import { parseDeadline } from '@/lib/jobs/validation'
import { isValidReceiptNumber } from '@/lib/utils'
import type { Result } from '@/lib/jobs/types'

// Rules for the cells staff edit straight in the list tables. Pure: the
// browser runs them for an instant message, the server runs them for real.
// Blank always means "clear" (null).

export const CLIENT_FIELDS = ['phone', 'email', 'a_number'] as const
export type ClientField = (typeof CLIENT_FIELDS)[number]
export const EB3_FIELDS = ['employer_name', 'priority_date'] as const
export type Eb3Field = (typeof EB3_FIELDS)[number]
export type InlineField = ClientField | Eb3Field | 'receipt_number'

export const FIELD_LABELS: Record<InlineField, string> = {
  phone: 'Phone',
  email: 'Email',
  a_number: 'A-Number',
  employer_name: 'Employer',
  priority_date: 'Priority date',
  receipt_number: 'Receipt #',
}

export function isClientField(value: unknown): value is ClientField {
  return typeof value === 'string' && (CLIENT_FIELDS as readonly string[]).includes(value)
}

export function isEb3Field(value: unknown): value is Eb3Field {
  return typeof value === 'string' && (EB3_FIELDS as readonly string[]).includes(value)
}

// Same loose pattern as lib/jobs/notify.ts (not imported: that module is server-side).
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
const fail = (error: string): Result<string | null> => ({ ok: false, error })
const ok = (value: string | null): Result<string | null> => ({ ok: true, value })

export function parseField(field: InlineField, raw: string): Result<string | null> {
  const text = raw.trim()
  if (text === '') return ok(null)
  switch (field) {
    case 'phone': {
      if (text.length > 30) return fail('Phone is too long (at most 30 characters).')
      if (!/^[\d\s+().-]+$/.test(text)) return fail('Phone can only have digits, spaces and + ( ) - .')
      if (text.replace(/\D/g, '').length < 7) return fail('Phone needs at least 7 digits.')
      return ok(text)
    }
    case 'email': {
      const email = text.toLowerCase()
      if (email.length > 254 || !EMAIL_RE.test(email)) return fail('Email looks invalid.')
      return ok(email)
    }
    case 'a_number': {
      const compact = text.toUpperCase().replace(/[\s#-]/g, '')
      const value = /^\d/.test(compact) ? `A${compact}` : compact
      if (!/^A\d{8,9}$/.test(value)) return fail('A-Number must look like A123456789 (A and 8–9 digits).')
      return ok(value)
    }
    case 'employer_name':
      return text.length > 120 ? fail('Employer is too long (at most 120 characters).') : ok(text)
    case 'priority_date': {
      const parsed = parseDeadline(text)
      return parsed.ok ? parsed : fail('Priority date must be a real date (YYYY-MM-DD).')
    }
    case 'receipt_number': {
      const value = text.replace(/\s+/g, '').toUpperCase()
      if (!isValidReceiptNumber(value)) return fail('Receipt # must look like IOE0912345678 (3 letters, 10 digits).')
      return ok(value)
    }
  }
}
