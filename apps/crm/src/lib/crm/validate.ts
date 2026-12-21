// apps/crm/src/lib/crm/validate.ts
// Mirrors the CHECK constraints of migration 038/039 so errors show on the
// field, in Vietnamese, before the database has to refuse anything.
import { vi } from '@/i18n/vi'
import { chicagoDay, dayOfDate } from '@/lib/followup/status'
import { isChannel, isLostReason, isOutcome, isResidence, isService, isSource, isTopic, type Topic } from './stages'
import type { ChildEntry, ConvertInput, DependentInput, InteractionInput, ProspectInput, ProspectSection, ProspectSectionPatch, Result, StageChange } from './types'

export type FormLike = Record<string, unknown>

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i

/** A database id (uuid v1–8). The one check every action, page and AI tool uses. */
export function isUuid(v: unknown): v is string {
  return typeof v === 'string' && UUID.test(v)
}
const SKEW_MS = 5 * 60 * 1000
const FOLLOW_UP_MAX_DAYS = 365

function isRealDate(s: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return false
  const d = new Date(`${s}T00:00:00Z`)
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s
}

function text(v: unknown): string | null {
  if (typeof v !== 'string') return null
  const t = v.trim()
  return t === '' ? null : t
}

function fail<T>(fieldErrors: Record<string, string>): Result<T> {
  return { ok: false, error: vi.errors.invalid, fieldErrors }
}

function limited(errors: Record<string, string>, key: string, value: string | null, max: number): string | null {
  if (value !== null && value.length > max) errors[key] = vi.errors.tooLong(max)
  return value
}

function parseAges(v: unknown): number[] | null {
  const t = text(v)
  if (t === null) return []
  const parts = t.split(/[\s,;]+/).filter(Boolean)
  if (parts.length > 15 || !parts.every((p) => /^\d{1,2}$/.test(p))) return null
  const ages = parts.map(Number)
  return ages.every((a) => a >= 0 && a <= 60) ? ages : null
}

/** Digits with the usual separators; one leading +; 7–15 digits (E.164 max). */
export function isPhone(s: string): boolean {
  if (!/^\+?[\d\s().-]+$/.test(s)) return false
  const digits = s.replace(/\D/g, '').length
  return digits >= 7 && digits <= 15
}

const FACEBOOK_HOST = /^([a-z0-9-]+\.)*(facebook\.com|fb\.com|fb\.me)$/i

/** "facebook.com/an" → "https://facebook.com/an" so the stored link opens and duplicates compare equal. */
export function withScheme(s: string): string {
  return /^[a-z][a-z0-9+.-]*:/i.test(s) ? s : `https://${s}`
}

/** A facebook.com / fb.com / fb.me link; the https:// may be left out. */
export function isFacebookUrl(s: string): boolean {
  try {
    const u = new URL(withScheme(s))
    return (u.protocol === 'https:' || u.protocol === 'http:') && FACEBOOK_HOST.test(u.hostname)
  } catch {
    return false
  }
}

export function parseProspectInput(raw: FormLike): Result<ProspectInput> {
  const e: Record<string, string> = {}
  const full_name = text(raw.full_name)
  if (full_name === null) e.full_name = vi.errors.required
  limited(e, 'full_name', full_name, 200)

  const email = limited(e, 'email', text(raw.email), 200)
  if (email !== null && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) e.email = vi.errors.email

  const yearText = text(raw.birth_year)
  let birth_year: number | null = null
  if (yearText !== null) {
    birth_year = /^\d{4}$/.test(yearText) ? Number(yearText) : NaN
    if (!(birth_year >= 1900 && birth_year <= new Date().getUTCFullYear())) e.birth_year = vi.errors.year
  }

  const residence = text(raw.residence)
  if (residence !== null && !isResidence(residence)) e.residence = vi.errors.invalid
  const source = text(raw.source)
  if (source !== null && !isSource(source)) e.source = vi.errors.invalid
  // 055: only sent by the admin form; absent = undefined, so the column is never written as null.
  const serviceText = text(raw.service)
  if (serviceText !== null && !isService(serviceText)) e.service = vi.errors.invalid
  const owner_id = text(raw.owner_id)
  if (owner_id !== null && !isUuid(owner_id)) e.owner_id = vi.errors.invalid

  const phone = limited(e, 'phone', text(raw.phone), 40)
  if (phone !== null && !e.phone && !isPhone(phone)) e.phone = vi.errors.phone
  const fbText = text(raw.facebook_url)
  const facebook_url = limited(e, 'facebook_url', fbText === null ? null : withScheme(fbText), 500)
  if (facebook_url !== null && !e.facebook_url && !isFacebookUrl(facebook_url)) e.facebook_url = vi.errors.facebookUrl

  const children_ages = parseAges(raw.children_ages)
  if (children_ages === null) e.children_ages = vi.errors.ages

  const value: ProspectInput = {
    full_name: full_name ?? '',
    phone,
    email,
    facebook_name: limited(e, 'facebook_name', text(raw.facebook_name), 200),
    facebook_url,
    birth_year,
    city: limited(e, 'city', text(raw.city), 100),
    state_region: limited(e, 'state_region', text(raw.state_region), 100),
    residence: residence as ProspectInput['residence'],
    has_spouse: raw.has_spouse === 'on' || raw.has_spouse === true || raw.has_spouse === 'true',
    children_ages: children_ages ?? [],
    source: source as ProspectInput['source'],
    source_detail: limited(e, 'source_detail', text(raw.source_detail), 200),
    // 055: absent = undefined (dropped by the client), never written as null.
    ...(serviceText !== null && isService(serviceText) ? { service: serviceText } : {}),
    owner_id,
    notes: limited(e, 'notes', text(raw.notes), 10000),
  }
  return Object.keys(e).length ? fail(e) : { ok: true, value }
}

const MAX_CHILDREN = 15

/** Calendar-date distance in whole years (a - b), birthday-aware. */
function yearsBetween(later: string, earlier: string): number {
  const [ly, lm, ld] = later.split('-').map(Number)
  const [ey, em, ed] = earlier.split('-').map(Number)
  return ly - ey - (lm < em || (lm === em && ld < ed) ? 1 : 0)
}

/**
 * The family card posts its children as one JSON string. Each row needs a date of
 * birth (preferred) or an age; same rules as crm_sync_children (045).
 * `today` is the Chicago date 'YYYY-MM-DD'.
 */
export function parseChildren(v: unknown, today: string): Result<ChildEntry[]> {
  const t = text(v)
  if (t === null) return { ok: true, value: [] }
  let rows: unknown
  try { rows = JSON.parse(t) } catch { return fail({ children: vi.errors.invalid }) }
  if (!Array.isArray(rows) || rows.length > MAX_CHILDREN) return fail({ children: vi.errors.childrenMax })
  const e: Record<string, string> = {}
  const value = rows.map((r, i): ChildEntry => {
    const row = (r && typeof r === 'object' ? r : {}) as Record<string, unknown>
    const name = text(row.name)
    const dob = text(row.dob)
    const ageText = text(typeof row.age === 'number' ? String(row.age) : row.age)
    if (name !== null && name.length > 100) e[`children.${i}`] = vi.errors.tooLong(100)
    if (dob !== null) {
      if (!isRealDate(dob) || dob > today || yearsBetween(today, dob) > 60) e[`children.${i}`] = vi.errors.childDob
      return { name, dob, age: null }
    }
    if (ageText === null) { e[`children.${i}`] = vi.errors.childNeedsAge; return { name, dob: null, age: null } }
    if (!/^\d{1,2}$/.test(ageText) || Number(ageText) > 60) e[`children.${i}`] = vi.form.childAgeError
    return { name, dob: null, age: Number(ageText) }
  })
  return Object.keys(e).length ? fail(e) : { ok: true, value }
}

const SECTION_FIELDS = {
  contact: ['full_name', 'phone', 'email', 'facebook_name', 'facebook_url'],
  source: ['source', 'source_detail', 'service'],
  family: ['birth_year', 'residence', 'city', 'state_region', 'has_spouse'],
} as const satisfies Record<ProspectSection, readonly (keyof ProspectInput)[]>

/**
 * One card of the prospect page: same rules as parseProspectInput, but only that
 * card's columns come out, so a save never touches another card's fields.
 */
export function parseProspectSection(section: ProspectSection, raw: FormLike, today: string): Result<ProspectSectionPatch> {
  // full_name is only posted by the contact card; the placeholder keeps the full parser's required rule quiet.
  const full = parseProspectInput(section === 'contact' ? raw : { ...raw, full_name: '-', children_ages: '' })
  const keys: readonly string[] = SECTION_FIELDS[section]
  const errors: Record<string, string> = {}
  if (!full.ok) for (const [k, msg] of Object.entries(full.fieldErrors ?? {})) if (keys.includes(k)) errors[k] = msg
  let children: ChildEntry[] | undefined
  if (section === 'family') {
    const c = parseChildren(raw.children, today)
    if (c.ok) children = c.value
    else Object.assign(errors, c.fieldErrors)
  }
  if (Object.keys(errors).length) return fail(errors)
  if (!full.ok) return full // an error outside this card's fields cannot happen; stay safe
  const patch: Record<string, unknown> = {}
  for (const k of keys) patch[k] = full.value[k as keyof ProspectInput]
  if (children) patch.children = children
  return { ok: true, value: patch as ProspectSectionPatch }
}

export function parseInteractionInput(raw: FormLike, now: Date, { requireCallbackTime = true }: { requireCallbackTime?: boolean } = {}): Result<InteractionInput> {
  const e: Record<string, string> = {}
  const channel = text(raw.channel)
  if (!isChannel(channel)) e.channel = vi.errors.required

  const whenText = text(raw.occurred_at)
  let occurred_at = now.toISOString()
  if (whenText !== null) {
    const d = new Date(whenText)
    if (Number.isNaN(d.getTime())) e.occurred_at = vi.errors.invalid
    else if (d.getTime() > now.getTime() + SKEW_MS) e.occurred_at = vi.errors.future
    else occurred_at = d.toISOString()
  }

  const durText = text(raw.duration_minutes)
  let duration_minutes: number | null = null
  if (durText !== null) {
    duration_minutes = /^\d{1,3}$/.test(durText) ? Number(durText) : NaN
    if (!(duration_minutes >= 0 && duration_minutes <= 600)) e.duration_minutes = vi.errors.minutes
  }

  const rawTopics = Array.isArray(raw.topics) ? raw.topics : raw.topics == null ? [] : [raw.topics]
  if (!rawTopics.every(isTopic)) e.topics = vi.errors.invalid
  const topics = [...new Set(rawTopics.filter(isTopic))] as Topic[]

  const outcome = text(raw.outcome) ?? 'reached'
  if (!isOutcome(outcome)) e.outcome = vi.errors.invalid

  const next_follow_up_on = text(raw.next_follow_up_on)
  if (next_follow_up_on !== null) {
    const today = chicagoDay(now)
    if (!isRealDate(next_follow_up_on)) e.next_follow_up_on = vi.errors.invalid
    else if (dayOfDate(next_follow_up_on) < today || dayOfDate(next_follow_up_on) > today + FOLLOW_UP_MAX_DAYS) e.next_follow_up_on = vi.errors.followUpDate
  }

  // 041: exact due time (ISO, computed in the user's zone by the form) + next step.
  const dueText = text(raw.follow_up_at)
  let follow_up: InteractionInput['follow_up'] = null
  if (dueText !== null) {
    const d = new Date(dueText)
    if (Number.isNaN(d.getTime())) e.follow_up_at = vi.errors.invalid
    else if (d.getTime() < now.getTime() - SKEW_MS || d.getTime() > now.getTime() + FOLLOW_UP_MAX_DAYS * 86_400_000) e.follow_up_at = vi.errors.followUpDate
    else follow_up = { due_at: d.toISOString(), next_action: limited(e, 'next_action', text(raw.next_action), 200) }
  }

  // The customer asked to be called back: their time is required.
  if (requireCallbackTime && outcome === 'callback' && dueText === null && next_follow_up_on === null) {
    e.next_follow_up_on = vi.errors.required
    e.follow_up_at = vi.errors.callbackTime
  }

  // Nothing was said on a missed call or a bad number: drop any conversation text.
  const talked = outcome !== 'no_answer' && outcome !== 'invalid_number'

  const value: InteractionInput = {
    outcome: outcome as InteractionInput['outcome'],
    next_follow_up_on,
    occurred_at,
    duration_minutes,
    channel: channel as InteractionInput['channel'],
    follow_up,
    topics: talked ? topics : [],
    customer_questions: talked ? limited(e, 'customer_questions', text(raw.customer_questions), 5000) : null,
    summary: talked ? limited(e, 'summary', text(raw.summary), 5000) : null,
    notes_to_remember: limited(e, 'notes_to_remember', text(raw.notes_to_remember), 5000),
  }
  return Object.keys(e).length ? fail(e) : { ok: true, value }
}

export function parseStageChange(raw: FormLike): Result<StageChange | null> {
  const stage = text(raw.stage)
  if (stage === null) return { ok: true, value: null }
  switch (stage) {
    case 'new':
    case 'consulting':
    case 'hot':
    case 'deciding':
      return { ok: true, value: { stage } }
    case 'appointment': {
      const at = text(raw.appointment_at)
      if (at !== null && Number.isNaN(new Date(at).getTime())) return fail({ appointment_at: vi.errors.invalid })
      return { ok: true, value: { stage, appointment_at: at === null ? null : new Date(at).toISOString() } }
    }
    case 'lost': {
      const reason = text(raw.lost_reason)
      if (!isLostReason(reason)) return fail({ lost_reason: vi.errors.required })
      const e: Record<string, string> = {}
      const lost_note = limited(e, 'lost_note', text(raw.lost_note), 1000)
      return Object.keys(e).length ? fail(e) : { ok: true, value: { stage, lost_reason: reason, lost_note } }
    }
    case 'signed':
      return { ok: false, error: vi.errors.useConvert }
    default:
      return fail({ stage: vi.errors.invalid })
  }
}

export const MAX_DEPENDENTS = 15

/**
 * The dependents list arrives as one JSON field. Mirrors 043: names 1–60,
 * spouse or child, optional past date of birth, at most one spouse, at most 15.
 * Errors go on `dep_<i>_<field>`, or on `dependents` for the list as a whole.
 */
export function parseDependents(v: unknown, today: Date, e: Record<string, string>): DependentInput[] {
  const t = text(v)
  if (t === null) return []
  let rows: unknown
  try { rows = JSON.parse(t) } catch { e.dependents = vi.errors.invalid; return [] }
  if (!Array.isArray(rows) || rows.length > MAX_DEPENDENTS) { e.dependents = vi.errors.invalid; return [] }
  const todayKey = today.toISOString().slice(0, 10)
  const out: DependentInput[] = []
  rows.forEach((r, i) => {
    const row = (r && typeof r === 'object' ? r : {}) as Record<string, unknown>
    const first_name = text(row.first_name)
    const middle_name = text(row.middle_name)
    const last_name = text(row.last_name)
    const dob = text(row.dob)
    if (first_name === null) e[`dep_${i}_first_name`] = vi.errors.required
    if (last_name === null) e[`dep_${i}_last_name`] = vi.errors.required
    limited(e, `dep_${i}_first_name`, first_name, 60)
    limited(e, `dep_${i}_middle_name`, middle_name, 60)
    limited(e, `dep_${i}_last_name`, last_name, 60)
    const relation = row.relation === 'spouse' || row.relation === 'child' ? row.relation : null
    if (relation === null) e[`dep_${i}_relation`] = vi.errors.required
    if (dob !== null && (!isRealDate(dob) || dob < '1900-01-01' || dob >= todayKey)) e[`dep_${i}_dob`] = vi.errors.dob
    out.push({ first_name: first_name ?? '', middle_name, last_name: last_name ?? '', relation: relation ?? 'child', dob })
  })
  if (out.filter((d) => d.relation === 'spouse').length > 1) e.dependents = vi.convert.oneSpouse
  return out
}

export function parseConvertInput(raw: FormLike, today: Date): Result<ConvertInput> {
  const e: Record<string, string> = {}
  const first_name = text(raw.first_name)
  const last_name = text(raw.last_name)
  if (first_name === null) e.first_name = vi.errors.required
  if (last_name === null) e.last_name = vi.errors.required
  limited(e, 'first_name', first_name, 100)
  limited(e, 'last_name', last_name, 100)

  const dob = text(raw.dob)
  const d = dob !== null && /^\d{4}-\d{2}-\d{2}$/.test(dob) ? new Date(`${dob}T00:00:00Z`) : null
  const real = d !== null && !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === dob
  if (dob !== null && (!real || d!.getUTCFullYear() < 1900 || dob >= today.toISOString().slice(0, 10))) e.dob = vi.errors.dob

  const path = text(raw.path)
  if (path !== 'vn_consular' && path !== 'us_aos') e.path = vi.errors.required

  const dependents = parseDependents(raw.dependents, today, e)

  return Object.keys(e).length
    ? fail(e)
    : { ok: true, value: { first_name: first_name!, last_name: last_name!, dob, path: path as ConvertInput['path'], dependents } }
}
