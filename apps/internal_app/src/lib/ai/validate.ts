import { parseField } from '@/lib/inline/fields'
import type { AiField } from './fields'
import type { DateOrder } from '@/i18n/format'

export interface Proposal {
  field: string
  label: string
  value: string
  current: string
  status: 'new' | 'changed' | 'check'
}
export interface Unreadable {
  field: string
  label: string
  raw: string
}
export interface ValidatedProposals {
  proposals: Proposal[]
  unreadable: Unreadable[]
}

type Parsed = { ok: true; value: string; ambiguous?: boolean } | { ok: false }

function realDate(y: number, m: number, d: number): string | null {
  const dt = new Date(Date.UTC(y, m - 1, d))
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== m - 1 || dt.getUTCDate() !== d) return null
  return `${String(y).padStart(4, '0')}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`
}

function parseDate(text: string, order: DateOrder): Parsed {
  const iso = /^(\d{4})-(\d{2})-(\d{2})$/.exec(text)
  if (iso) {
    const v = realDate(+iso[1], +iso[2], +iso[3])
    return v ? { ok: true, value: v } : { ok: false }
  }
  const us = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(text)
  if (us) {
    // Typed dates: month first (English UI) or day first (Vietnamese UI).
    const m = order === 'DMY' ? +us[2] : +us[1]
    const d = order === 'DMY' ? +us[1] : +us[2]
    const v = realDate(+us[3], m, d)
    if (!v) return { ok: false }
    return { ok: true, value: v, ambiguous: m <= 12 && d <= 12 && m !== d }
  }
  return { ok: false }
}

export function parseValue(field: AiField, text: string, order: DateOrder = 'MDY'): Parsed {
  switch (field.type) {
    case 'phone':
    case 'email':
    case 'a_number': {
      const r = parseField(field.type, text)
      return r.ok && r.value ? { ok: true, value: r.value } : { ok: false }
    }
    case 'date':
      return parseDate(text, order)
    case 'enum': {
      const hit = field.options?.find((o) => o.toLowerCase() === text.toLowerCase())
      return hit ? { ok: true, value: hit } : { ok: false }
    }
    case 'text':
      return text.length > 120 ? { ok: false } : { ok: true, value: text }
  }
}

const same = (field: AiField, a: string, b: string) =>
  field.type === 'phone' ? a.replace(/\D/g, '') === b.replace(/\D/g, '') : a.toLowerCase() === b.toLowerCase()

/** Checks what the model returned against the field rules. Never clears a value. */
export function validateProposals(
  fields: readonly AiField[],
  raw: unknown,
  current: Record<string, string | null | undefined>,
  order: DateOrder = 'MDY'
): ValidatedProposals {
  const out: ValidatedProposals = { proposals: [], unreadable: [] }
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out
  const obj = raw as Record<string, unknown>

  for (const field of fields) {
    const v = obj[field.key]
    if (typeof v !== 'string') continue
    const text = v.trim()
    if (text === '') continue
    const parsed = parseValue(field, text, order)
    if (!parsed.ok) {
      out.unreadable.push({ field: field.key, label: field.label, raw: text })
      continue
    }
    const cur = (current[field.key] ?? '').trim()
    if (cur !== '' && same(field, cur, parsed.value)) continue
    out.proposals.push({
      field: field.key,
      label: field.label,
      value: parsed.value,
      current: cur,
      status: parsed.ambiguous ? 'check' : cur === '' ? 'new' : 'changed',
    })
  }
  return out
}
