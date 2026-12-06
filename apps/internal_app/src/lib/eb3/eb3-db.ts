import type { SupabaseClient } from '@supabase/supabase-js'
import type { ClientBrief, Result } from '@/lib/jobs/types'
import { totalPaid } from './balance'
import { describeMilestoneChange, milestoneStages, type Eb3Milestone, type MilestoneFlag, type MilestoneInput } from './milestones'
import { EB3_COUNTRY, FALLBACK_COUNTRY, type BulletinSnapshot, type Chart, type Cutoff } from './priority-date'
import { STAGE_LABELS, canChangePath, isStageAllowed, type Eb3Path, type Eb3Stage } from './stages'
import type { DependentInput, FieldPatch, NewEb3CaseInput, NoteInput, PaymentInput } from './validation'
import type {
  Eb3CaseBrief,
  Eb3CaseRow,
  Eb3Dependent,
  Eb3Detail,
  Eb3Event,
  Eb3ListRow,
  Eb3Payment,
  Eb3PortalFields,
} from './types'

// All EB-3 reads and writes. Access is decided by RLS (migration 021):
// staff + admin read/write, only admins delete cases.

export type Db = Pick<SupabaseClient, 'from'>
type Raw = Record<string, unknown>

export const EB3_LIST_LIMIT = 500

const CASE_KEYS = [
  'id', 'client_id', 'stage', 'path', 'visa_category', 'priority_date', 'perm_filed_on', 'perm_approved_on',
  'i140_receipt', 'i140_filed_on', 'i140_approved_on', 'i485_receipt', 'nvc_case_number', 'employer_name',
  'employer_state', 'job_title', 'wage_amount', 'wage_unit', 'fee_total', 'stage_changed_at', 'created_at', 'updated_at',
] as const
const CASE_COLUMNS = CASE_KEYS.join(', ')
const PORTAL_KEYS = [
  'employer_address', 'employer_city', 'employer_zip', 'work_location', 'work_schedule', 'hours_per_week',
  'soc_code', 'job_description', 'employer_matched_on', 'perm_case_number', 'eta9089_filed_on', 'perm_expires_on',
  'perm_status', 'uscis_status', 'i140_notice_on', 'nvc_created_on', 'nvc_invoice_id', 'ds260_status', 'dq_on',
  'embassy', 'interview_on', 'interview_status', 'visa_issued_on',
] as const
const PORTAL_COLUMNS = PORTAL_KEYS.join(', ')
// FK hints: eb3_dependents also points at clients, so name the edge.
const CLIENT_EMBED = 'client:clients!eb3_cases_client_id_fkey(id, first_name, last_name)'

const fail = (error: string): { ok: false; error: string } => ({ ok: false, error })
const num = (value: unknown): number | null => (value === null || value === undefined ? null : Number(value))
const newestFirst = (a: { created_at: string }, b: { created_at: string }) => b.created_at.localeCompare(a.created_at)

function toCaseRow(raw: Raw): Eb3CaseRow {
  const row = Object.fromEntries(CASE_KEYS.map((key) => [key, raw[key] ?? null])) as unknown as Eb3CaseRow
  return { ...row, wage_amount: num(raw.wage_amount), fee_total: num(raw.fee_total) }
}

function toPortalFields(raw: Raw): Eb3PortalFields {
  const fields = Object.fromEntries(PORTAL_KEYS.map((key) => [key, raw[key] ?? null])) as unknown as Eb3PortalFields
  return { ...fields, hours_per_week: num(raw.hours_per_week) }
}

/** Most recently touched first. Throws: an RLS-empty list and an error must not look alike. */
export async function listEb3Cases(db: Db): Promise<Eb3ListRow[]> {
  const { data, error } = await db
    .from('eb3_cases')
    .select(`${CASE_COLUMNS}, ${CLIENT_EMBED}, payments!payments_eb3_case_id_fkey(amount)`)
    .order('updated_at', { ascending: false })
    .limit(EB3_LIST_LIMIT)
  if (error) throw error
  return ((data ?? []) as unknown as Raw[]).map((raw) => ({
    ...toCaseRow(raw),
    client: (raw.client as ClientBrief | null) ?? null,
    paid: totalPaid(((raw.payments as { amount: unknown }[] | null) ?? []).map((p) => ({ amount: Number(p.amount) }))),
  }))
}

export async function listEb3CasesForClient(db: Db, clientId: string): Promise<Eb3CaseBrief[]> {
  const { data, error } = await db
    .from('eb3_cases')
    .select('id, stage')
    .eq('client_id', clientId)
    .order('created_at', { ascending: false })
  if (error) throw error
  return (data ?? []) as Eb3CaseBrief[]
}

/** One case with its timeline, people and payments; null when missing or hidden. */
export async function findEb3Case(db: Db, id: string): Promise<Eb3Detail | null> {
  const { data, error } = await db
    .from('eb3_cases')
    .select(
      `${CASE_COLUMNS}, ${PORTAL_COLUMNS}, ${CLIENT_EMBED}, ` +
        'events:eb3_events(id, kind, from_stage, to_stage, milestone_stage, body, client_visible, created_at, author:profiles!eb3_events_author_id_fkey(full_name)), ' +
        'milestones:eb3_milestones(stage, flag, completed_on, client_note, internal_note, updated_at), ' +
        'dependents:eb3_dependents(id, full_name, first_name, middle_name, last_name, relation, date_of_birth, client_id, country_of_birth, citizenship_country, passport_number, passport_expires_on, applicant_status, client_note, internal_note, client_updated_at), ' +
        'payments:payments!payments_eb3_case_id_fkey(id, amount, payment_date, method, milestone_label)'
    )
    .eq('id', id)
    .maybeSingle()
  if (error) throw error
  if (!data) return null
  const raw = data as unknown as Raw

  const events: Eb3Event[] = ((raw.events as Raw[] | null) ?? [])
    .map((e) => ({
      id: e.id as string,
      kind: e.kind as Eb3Event['kind'],
      from_stage: (e.from_stage as Eb3Stage | null) ?? null,
      to_stage: (e.to_stage as Eb3Stage | null) ?? null,
      milestone_stage: (e.milestone_stage as Eb3Stage | null) ?? null,
      body: (e.body as string | null) ?? null,
      client_visible: Boolean(e.client_visible),
      created_at: e.created_at as string,
      author_name: (e.author as { full_name: string | null } | null)?.full_name ?? null,
    }))
    .sort(newestFirst)

  const dependents = (((raw.dependents as Eb3Dependent[] | null) ?? []) as Eb3Dependent[])
    .map((d) => ({
      ...d,
      middle_name: d.middle_name ?? null,
      date_of_birth: d.date_of_birth ?? null,
      client_id: d.client_id ?? null,
      country_of_birth: d.country_of_birth ?? null,
      citizenship_country: d.citizenship_country ?? null,
      passport_number: d.passport_number ?? null,
      passport_expires_on: d.passport_expires_on ?? null,
      applicant_status: d.applicant_status ?? 'included',
      client_note: d.client_note ?? null,
      internal_note: d.internal_note ?? null,
    }))
    .sort((a, b) =>
      a.relation === b.relation ? a.full_name.localeCompare(b.full_name) : a.relation === 'spouse' ? -1 : 1
    )

  const payments: Eb3Payment[] = ((raw.payments as Raw[] | null) ?? [])
    .map((p) => ({
      id: p.id as string,
      amount: Number(p.amount),
      payment_date: p.payment_date as string,
      method: p.method as Eb3Payment['method'],
      milestone_label: (p.milestone_label as string | null) ?? null,
    }))
    .sort((a, b) => b.payment_date.localeCompare(a.payment_date))

  return {
    ...toCaseRow(raw),
    ...toPortalFields(raw),
    client: (raw.client as ClientBrief | null) ?? null,
    events,
    dependents,
    payments,
    milestones: ((raw.milestones as Raw[] | null) ?? []).map(toMilestone),
  }
}

/** Newest published bulletin, EB-3 cells for Vietnam and All Chargeability only. null on any problem (spec §5). */
export async function latestBulletin(db: Db): Promise<BulletinSnapshot | null> {
  const { data, error } = await db
    .from('visa_bulletins')
    .select('month, uscis_employment_chart, cutoffs:visa_bulletin_cutoffs(chart, category, country, kind, cutoff_date)')
    .eq('status', 'published')
    .order('month', { ascending: false })
    .limit(1)
    .maybeSingle()
  if (error || !data) return null
  const raw = data as unknown as Raw
  return {
    month: raw.month as string,
    uscisEmploymentChart: (raw.uscis_employment_chart as Chart | null) ?? null,
    cutoffs: ((raw.cutoffs as Cutoff[] | null) ?? []).filter(
      (c) =>
        (c.country === EB3_COUNTRY || c.country === FALLBACK_COUNTRY) &&
        (c.category === 'EB3_OW' || c.category === 'EB3')
    ),
  }
}

export async function insertEb3Case(db: Db, input: NewEb3CaseInput): Promise<Result<{ id: string }>> {
  const { data, error } = await db
    .from('eb3_cases')
    .insert({ client_id: input.clientId, path: input.path, visa_category: input.visaCategory })
    .select('id')
    .single()
  if (error) return fail(error.message)
  return { ok: true, value: { id: (data as { id: string }).id } }
}

async function readPathAndStage(db: Db, id: string): Promise<Result<{ path: Eb3Path; stage: Eb3Stage }>> {
  const { data, error } = await db.from('eb3_cases').select('path, stage').eq('id', id).maybeSingle()
  if (error) return fail(error.message)
  if (!data) return fail('EB-3 case not found.')
  return { ok: true, value: data as { path: Eb3Path; stage: Eb3Stage } }
}

/** RLS turns a refused update into zero rows, so count them. */
export async function updateFields(db: Db, id: string, patch: FieldPatch): Promise<Result<null>> {
  const { data, error } = await db.from('eb3_cases').update(patch).eq('id', id).select('id')
  if (error) return fail(error.message)
  if (((data ?? []) as unknown[]).length === 0) return fail('EB-3 case not found or not editable.')
  return { ok: true, value: null }
}

/** The path is read from the database, never trusted from the browser. */
export async function setStage(db: Db, id: string, stage: Eb3Stage): Promise<Result<null>> {
  const current = await readPathAndStage(db, id)
  if (!current.ok) return current
  if (!isStageAllowed(current.value.path, stage)) {
    return fail(`${STAGE_LABELS[stage]} is not a stage on this case's path.`)
  }
  if (current.value.stage === stage) return { ok: true, value: null }
  return updateFields(db, id, { stage })
}

export async function setPath(db: Db, id: string, path: Eb3Path): Promise<Result<null>> {
  const current = await readPathAndStage(db, id)
  if (!current.ok) return current
  if (current.value.path === path) return { ok: true, value: null }
  if (!canChangePath(current.value.stage)) {
    return fail('Move the case back to a shared stage (before NVC or I-485) to change its path.')
  }
  return updateFields(db, id, { path })
}

const MILESTONE_COLUMNS = 'stage, flag, completed_on, client_note, internal_note, updated_at'

function toMilestone(raw: Raw): Eb3Milestone {
  return {
    stage: raw.stage as Eb3Stage,
    flag: (raw.flag as MilestoneFlag | null) ?? null,
    completed_on: (raw.completed_on as string | null) ?? null,
    client_note: (raw.client_note as string | null) ?? null,
    internal_note: (raw.internal_note as string | null) ?? null,
    updated_at: (raw.updated_at as string | undefined) ?? '',
  }
}

/** The path is read from the database. Saves nothing when nothing changed; one staff-only audit line otherwise. */
export async function saveMilestone(db: Db, caseId: string, input: MilestoneInput): Promise<Result<null>> {
  const current = await readPathAndStage(db, caseId)
  if (!current.ok) return current
  if (!milestoneStages(current.value.path).includes(input.stage)) {
    return fail(`${STAGE_LABELS[input.stage]} is not a milestone on this case's path.`)
  }
  const { data, error: readError } = await db
    .from('eb3_milestones')
    .select(MILESTONE_COLUMNS)
    .eq('eb3_case_id', caseId)
    .eq('stage', input.stage)
    .maybeSingle()
  if (readError) return fail(readError.message)
  const summary = describeMilestoneChange(data ? toMilestone(data as unknown as Raw) : null, input)
  if (summary === '') return { ok: true, value: null }

  const { error } = await db.from('eb3_milestones').upsert(
    {
      eb3_case_id: caseId,
      stage: input.stage,
      flag: input.flag,
      completed_on: input.completedOn,
      client_note: input.clientNote,
      internal_note: input.internalNote,
    },
    { onConflict: 'eb3_case_id,stage' }
  )
  if (error) return fail(error.message)
  const { error: eventError } = await db.from('eb3_events').insert({
    eb3_case_id: caseId,
    kind: 'milestone_update',
    milestone_stage: input.stage,
    body: `${STAGE_LABELS[input.stage]}: ${summary}`,
    client_visible: false,
  })
  return eventError ? fail(`Saved, but the history line failed: ${eventError.message}`) : { ok: true, value: null }
}

export async function insertNote(db: Db, caseId: string, note: NoteInput): Promise<Result<null>> {
  const { error } = await db
    .from('eb3_events')
    .insert({ eb3_case_id: caseId, kind: 'note', body: note.body, client_visible: note.clientVisible })
  return error ? fail(error.message) : { ok: true, value: null }
}

const dependentRow = (d: DependentInput) => ({
  first_name: d.firstName,
  middle_name: d.middleName,
  last_name: d.lastName,
  relation: d.relation,
  date_of_birth: d.dateOfBirth,
  country_of_birth: d.countryOfBirth,
  citizenship_country: d.citizenshipCountry,
  passport_number: d.passportNumber,
  passport_expires_on: d.passportExpiresOn,
  applicant_status: d.applicantStatus,
  client_note: d.clientNote,
  internal_note: d.internalNote,
})

export async function insertDependent(db: Db, caseId: string, d: DependentInput): Promise<Result<null>> {
  const { error } = await db.from('eb3_dependents').insert({ eb3_case_id: caseId, ...dependentRow(d) })
  return error ? fail(error.message) : { ok: true, value: null }
}

export async function updateDependent(db: Db, dependentId: string, d: DependentInput): Promise<Result<null>> {
  const { data, error } = await db.from('eb3_dependents').update(dependentRow(d)).eq('id', dependentId).select('id')
  if (error) return fail(error.message)
  if (((data ?? []) as unknown[]).length === 0) return fail('Person not found.')
  return { ok: true, value: null }
}

export async function deleteDependent(db: Db, dependentId: string): Promise<Result<null>> {
  const { data, error } = await db.from('eb3_dependents').delete().eq('id', dependentId).select('id')
  if (error) {
    if (error.code === '23503') return fail('This person has documents. Remove their documents first, then remove the person.')
    return fail(error.message)
  }
  if (((data ?? []) as unknown[]).length === 0) return fail('Person not found.')
  return { ok: true, value: null }
}

/** logged_by defaults to auth.uid(); the 016 policy requires exactly that. */
export async function insertPayment(db: Db, caseId: string, p: PaymentInput): Promise<Result<null>> {
  const { error } = await db.from('payments').insert({
    eb3_case_id: caseId,
    amount: p.amount,
    payment_date: p.paymentDate,
    method: p.method,
    milestone_label: p.milestoneLabel,
  })
  return error ? fail(error.message) : { ok: true, value: null }
}

export async function deletePayment(db: Db, paymentId: string): Promise<Result<null>> {
  const { data, error } = await db.from('payments').delete().eq('id', paymentId).select('id')
  if (error) return fail(error.message)
  if (((data ?? []) as unknown[]).length === 0) return fail('Payment not found, or only an admin can delete it.')
  return { ok: true, value: null }
}

/** Timeline and people go with the case (cascade); payments stay with eb3_case_id = null. */
export async function deleteEb3Case(db: Db, id: string): Promise<Result<{ clientId: string }>> {
  const { data, error } = await db.from('eb3_cases').delete().eq('id', id).select('client_id')
  if (error) return fail(error.message)
  const rows = (data ?? []) as { client_id: string }[]
  if (rows.length === 0) return fail('EB-3 case not found or not deletable.')
  return { ok: true, value: { clientId: rows[0].client_id } }
}
