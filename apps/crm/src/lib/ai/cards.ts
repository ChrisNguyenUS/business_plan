// apps/crm/src/lib/ai/cards.ts
// The model only ever proposes cards. A card is built from its arguments, then run through
// the same parsers the real actions use, so a bad value shows on the card instead of at save.
import { vi } from '@/i18n/vi'
import { fromZoneInput } from '@/lib/crm/tz'
import { CHANNELS, LOST_REASONS, OUTCOMES, SOURCES, TOPICS, RESIDENCES } from '@/lib/crm/stages'
import type { Prospect } from '@/lib/crm/types'
import { parseInteractionInput, parseProspectInput, parseStageChange } from '@/lib/crm/validate'

export const CARD_TYPES = ['create_prospect', 'update_prospect', 'log_interaction'] as const
export type CardType = (typeof CARD_TYPES)[number]
export const isCardType = (x: unknown): x is CardType => typeof x === 'string' && (CARD_TYPES as readonly string[]).includes(x)

export type FieldType = 'text' | 'textarea' | 'enum' | 'multi' | 'date' | 'datetime' | 'boolean'
export interface CardField {
  key: string
  label: string
  value: string
  type: FieldType
  options?: readonly { value: string; label: string }[]
  required?: boolean
  before?: string
  flag?: 'invalid' | 'check'
  raw?: string
  error?: string
}
export interface CardDuplicate { id: string; full_name: string }
export interface AssistantCard {
  id: string
  type: CardType
  title: string
  fields: CardField[]
  prospectId?: string
  prospectName?: string
  duplicates?: CardDuplicate[]
  confirmDuplicates?: boolean
}
export type CardForm = { ok: true; form: FormData } | { ok: false; error: string; fieldErrors?: Record<string, string> }

export type Spec = Pick<CardField, 'key' | 'label' | 'type' | 'options' | 'required'>

const opts = (codes: readonly string[], labels: Record<string, string>) => codes.map((value) => ({ value, label: labels[value] }))
const STAGE_CODES = ['new', 'consulting', 'hot', 'appointment', 'deciding', 'lost'] as const

export const PROSPECT_SPECS: Spec[] = [
  { key: 'full_name', label: vi.form.fullName, type: 'text', required: true },
  { key: 'phone', label: vi.form.phone, type: 'text' },
  { key: 'email', label: vi.form.email, type: 'text' },
  { key: 'facebook_name', label: vi.form.facebookName, type: 'text' },
  { key: 'facebook_url', label: vi.form.facebookUrl, type: 'text' },
  { key: 'birth_year', label: vi.form.birthYear, type: 'text' },
  { key: 'city', label: vi.form.city, type: 'text' },
  { key: 'state_region', label: vi.form.stateRegion, type: 'text' },
  { key: 'residence', label: vi.form.residence, type: 'enum', options: opts(RESIDENCES, vi.residence) },
  { key: 'has_spouse', label: vi.form.hasSpouse, type: 'boolean' },
  { key: 'children_ages', label: vi.form.childrenAges, type: 'text' },
  { key: 'source', label: vi.form.source, type: 'enum', options: opts(SOURCES, vi.source) },
  { key: 'source_detail', label: vi.form.sourceDetail, type: 'text' },
  { key: 'notes', label: vi.form.notes, type: 'textarea' },
]

export const LOG_SPECS: Spec[] = [
  { key: 'outcome', label: vi.log.outcome, type: 'enum', required: true, options: opts(OUTCOMES, vi.outcome) },
  { key: 'occurred_at', label: vi.log.when, type: 'datetime' },
  { key: 'duration_minutes', label: vi.log.duration, type: 'text' },
  { key: 'channel', label: vi.log.channel, type: 'enum', required: true, options: opts(CHANNELS, vi.channel) },
  { key: 'topics', label: vi.log.topics, type: 'multi', options: opts(TOPICS, vi.topic) },
  { key: 'customer_questions', label: vi.log.questions, type: 'textarea' },
  { key: 'notes_to_remember', label: vi.log.remember, type: 'textarea' },
  { key: 'follow_up_at', label: vi.log.followUp, type: 'datetime' },
  { key: 'next_action', label: vi.log.nextAction, type: 'text' },
  { key: 'stage', label: vi.log.changeStage, type: 'enum', options: opts(STAGE_CODES, vi.stage) },
  { key: 'appointment_at', label: vi.log.appointmentAt, type: 'datetime' },
  { key: 'lost_reason', label: vi.log.lostReason, type: 'enum', options: opts(LOST_REASONS, vi.lostReason) },
  { key: 'lost_note', label: vi.log.lostNote, type: 'text' },
]

const TITLES: Record<CardType, string> = {
  create_prospect: vi.ai.cardCreate,
  update_prospect: vi.ai.cardUpdate,
  log_interaction: vi.ai.cardLog,
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i
const RAW_MAX = 200
const LIST_KEYS = new Set(['topics', 'children_ages'])

function toText(key: string, v: unknown): string {
  if (typeof v === 'string') return v.trim()
  if (typeof v === 'number' && Number.isFinite(v)) return String(v)
  if (typeof v === 'boolean') return v ? 'true' : ''
  if (Array.isArray(v) && LIST_KEYS.has(key)) {
    return v
      .filter((x) => typeof x === 'string' || typeof x === 'number')
      .map((x) => String(x).trim())
      .filter(Boolean)
      .join(key === 'topics' ? ',' : ', ')
  }
  return ''
}

function normalise(spec: Spec, v: unknown): string {
  const t = toText(spec.key, v)
  if (spec.type === 'boolean') return t === 'true' ? 'true' : ''
  return t
}

function enumProblem(spec: Spec, value: string): string | null {
  if (value === '') return null
  if (spec.key === 'stage' && value === 'signed') return vi.errors.useConvert
  const allowed = (spec.options ?? []).map((o) => o.value)
  if (spec.type === 'enum') return allowed.includes(value) ? null : vi.errors.invalid
  if (spec.type === 'multi') return value.split(',').every((c) => allowed.includes(c.trim())) ? null : vi.errors.invalid
  return null
}

const record = (v: unknown): Record<string, unknown> | null => (typeof v === 'object' && v !== null && !Array.isArray(v) ? (v as Record<string, unknown>) : null)

export function toCard(type: CardType, args: Record<string, unknown>, newId: () => string, now: Date, tz: string): AssistantCard | null {
  let prospectId: string | undefined
  let source: Record<string, unknown>
  let specs: Spec[]

  if (type === 'create_prospect') {
    source = args
    specs = PROSPECT_SPECS
  } else {
    if (typeof args.prospect_id !== 'string' || !UUID.test(args.prospect_id)) return null
    prospectId = args.prospect_id
    if (type === 'update_prospect') {
      const fields = record(args.fields)
      if (!fields) return null
      source = fields
      specs = PROSPECT_SPECS.filter((s) => normalise(s, fields[s.key]) !== '')
      if (specs.length === 0) return null
    } else {
      source = args
      specs = LOG_SPECS
    }
  }

  const fields: CardField[] = specs.map((s) => {
    let value = normalise(s, source[s.key])
    if (type === 'log_interaction' && s.key === 'outcome' && value === '') value = 'reached'
    const field: CardField = { key: s.key, label: s.label, value, type: s.type }
    if (s.options) field.options = s.options
    if (s.required) field.required = true
    const problem = enumProblem(s, value)
    if (problem) {
      field.flag = 'invalid'
      field.raw = value.slice(0, RAW_MAX)
      field.error = problem
      field.value = ''
    }
    return field
  })

  const values = Object.fromEntries(fields.map((f) => [f.key, f.value]))
  const checked = cardToForm(type, values, now, tz)
  if (!checked.ok && checked.fieldErrors) {
    for (const f of fields) {
      const error = checked.fieldErrors[f.key]
      if (!error || f.flag) continue
      f.flag = 'invalid'
      f.error = error
      if (f.value !== '') {
        f.raw = f.value.slice(0, RAW_MAX)
        f.value = ''
      }
    }
  }

  return { id: newId(), type, title: TITLES[type], fields, ...(prospectId ? { prospectId } : {}) }
}

function prospectToEntries(p: Prospect): Record<string, string> {
  const out: Record<string, string> = {}
  const set = (k: string, v: string | number | null) => {
    if (v !== null && v !== '') out[k] = String(v)
  }
  set('full_name', p.full_name)
  set('phone', p.phone)
  set('email', p.email)
  set('facebook_name', p.facebook_name)
  set('facebook_url', p.facebook_url)
  set('birth_year', p.birth_year)
  set('city', p.city)
  set('state_region', p.state_region)
  set('residence', p.residence)
  if (p.has_spouse) out.has_spouse = 'on'
  if (p.children_ages.length) out.children_ages = p.children_ages.join(', ')
  set('source', p.source)
  set('source_detail', p.source_detail)
  set('notes', p.notes)
  return out
}

const agesKey = (s: string) => s.split(/[\s,;]+/).filter(Boolean).join(',')

function fail(fieldErrors: Record<string, string>): CardForm {
  return { ok: false, error: vi.errors.invalid, fieldErrors }
}

function prospectForm(type: 'create_prospect' | 'update_prospect', values: Record<string, string>, current?: Prospect): CardForm {
  const entries: Record<string, string> = type === 'update_prospect' && current ? prospectToEntries(current) : {}
  const before = { ...entries }
  for (const [k, v] of Object.entries(values)) {
    if (k === 'has_spouse') {
      if (v === 'true') entries.has_spouse = 'on'
      else if (type === 'update_prospect') delete entries.has_spouse
    } else if (v !== '') {
      entries[k] = v
    }
  }
  if (type === 'update_prospect' && current) {
    const changed = Object.keys(values).some((k) => {
      const a = entries[k] ?? ''
      const b = before[k] ?? ''
      return k === 'children_ages' ? agesKey(a) !== agesKey(b) : a !== b
    })
    if (!changed) return { ok: false, error: vi.ai.nothingToChange }
  }
  // Without `current` an update card only holds the changed fields; the required name is not its business.
  const toCheck = type === 'update_prospect' && !current && !entries.full_name ? { ...entries, full_name: 'x' } : entries
  const parsed = parseProspectInput(toCheck)
  if (!parsed.ok) return { ok: false, error: parsed.error, fieldErrors: parsed.fieldErrors }
  const form = new FormData()
  for (const [k, v] of Object.entries(entries)) form.append(k, v)
  return { ok: true, form }
}

function logForm(values: Record<string, string>, now: Date, tz: string): CardForm {
  const errors: Record<string, string> = {}
  const form = new FormData()
  for (const [k, v] of Object.entries(values)) {
    if (v === '') continue
    if (k === 'occurred_at' || k === 'appointment_at' || k === 'follow_up_at') {
      // Wall time in the staff member's own zone, like the log form.
      const iso = fromZoneInput(v, tz)
      if (iso === null) errors[k] = vi.errors.invalid
      else form.append(k, iso)
    } else if (k === 'topics') {
      for (const t of v.split(',')) if (t.trim()) form.append('topics', t.trim())
    } else {
      form.append(k, v)
    }
  }
  const entries = Object.fromEntries(form)
  const interaction = parseInteractionInput({ ...entries, topics: form.getAll('topics') }, now)
  if (!interaction.ok) Object.assign(errors, { ...interaction.fieldErrors, ...errors })
  const stage = parseStageChange(entries)
  if (!stage.ok) Object.assign(errors, stage.fieldErrors ?? { stage: stage.error })
  return Object.keys(errors).length ? fail(errors) : { ok: true, form }
}

export function cardToForm(type: CardType, values: Record<string, string>, now: Date, tz: string, current?: Prospect): CardForm {
  return type === 'log_interaction' ? logForm(values, now, tz) : prospectForm(type, values, current)
}
