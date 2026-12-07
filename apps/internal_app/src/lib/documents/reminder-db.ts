// apps/internal_app/src/lib/documents/reminder-db.ts
import type { Result } from '@/lib/jobs/types'
import type { SendEmail } from '@/lib/jobs/mailer'
import { listCaseDocuments, type Db } from '@/lib/eb3/documents-db'
import { listJobDocuments } from '@/lib/jobs/documents-db'
import {
  outstanding,
  parseReminderInput,
  reminderPortalUrl,
  renderReminderDraft,
  renderReminderEmail,
  type ReminderItem,
  type ReminderKind,
  type ReminderLanguage,
} from './reminder'

// Reads and writes for document reminders. Access is decided by RLS: a job (and its
// reminders) is visible to admins only, an EB-3 case to staff (migrations 010, 021, 034).

export interface ReminderTarget {
  email: string | null
  clientName: string
  serviceEn: string | null
  serviceVi: string | null
  items: ReminderItem[]
}

export interface ReminderLog {
  id: string
  created_at: string
  author_name: string | null
  to_email: string
  language: ReminderLanguage
  subject: string
  body: string
  status: 'sent' | 'failed'
  error: string | null
}

export interface ReminderPanel {
  outstanding: number
  /** Why the button is disabled; null when a reminder can be drafted. */
  problem: string | null
  reminders: ReminderLog[]
}

export interface ReminderDraft {
  to: string
  subject: string
  body: string
}

export const UNKNOWN_TARGET = 'Unknown case or service.'
const NOTHING = 'Nothing is outstanding.'
// Loose on purpose: it only catches a typo before a send; the provider is the real judge.
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

type ClientRow = { email: string | null; first_name: string | null; last_name: string | null } | null
const fail = (error: string): { ok: false; error: string } => ({ ok: false, error })
const nameOf = (c: ClientRow) => [c?.first_name, c?.last_name].filter((p) => p && p.trim()).join(' ').trim()
const column = (kind: ReminderKind) => (kind === 'eb3' ? 'eb3_case_id' : 'job_id')

function emailProblem(email: string | null): string | null {
  const to = email?.trim() ?? ''
  if (!to) return 'This client has no email address on file.'
  if (to.length > 320) return 'The client email address looks invalid.'
  if (!EMAIL_RE.test(to)) return 'The client email address looks invalid.'
  return null
}

/** The case or job, its client and what the client still owes; null when missing or hidden by RLS. */
export async function loadReminderTarget(db: Db, kind: ReminderKind, id: string): Promise<ReminderTarget | null> {
  if (kind === 'eb3') {
    const { data, error } = await db
      .from('eb3_cases')
      .select('id, client:clients!eb3_cases_client_id_fkey(email, first_name, last_name), dependents:eb3_dependents!eb3_dependents_eb3_case_id_fkey(id, full_name)')
      .eq('id', id)
      .maybeSingle()
    if (error) throw error
    if (!data) return null
    const row = data as unknown as { client: ClientRow; dependents: { id: string; full_name: string }[] | null }
    const people = new Map((row.dependents ?? []).map((d) => [d.id, d.full_name]))
    const requests = await listCaseDocuments(db, id)
    return { email: row.client?.email ?? null, clientName: nameOf(row.client), serviceEn: null, serviceVi: null, items: outstanding(requests, people) }
  }
  const { data, error } = await db
    .from('jobs')
    .select('id, description, client:clients!jobs_client_id_fkey(email, first_name, last_name), template:job_templates!jobs_template_key_fkey(title_vi)')
    .eq('id', id)
    .maybeSingle()
  if (error) throw error
  if (!data) return null
  const row = data as unknown as { description: string | null; client: ClientRow; template: { title_vi: string | null } | null }
  const requests = await listJobDocuments(db, id)
  return {
    email: row.client?.email ?? null,
    clientName: nameOf(row.client),
    serviceEn: row.description,
    serviceVi: row.template?.title_vi ?? null,
    items: outstanding(requests),
  }
}

/** The newest 20 reminders of one case or job. */
export async function listReminders(db: Db, kind: ReminderKind, id: string): Promise<ReminderLog[]> {
  const { data, error } = await db
    .from('document_reminders')
    .select('id, created_at, to_email, language, subject, body, status, error, author:profiles!document_reminders_created_by_fkey(full_name)')
    .eq(column(kind), id)
    .order('created_at', { ascending: false })
    .limit(20)
  if (error) throw error
  return ((data as unknown as (Omit<ReminderLog, 'author_name'> & { author: { full_name: string | null } | null })[] | null) ?? []).map(
    ({ author, ...rest }) => ({ ...rest, author_name: author?.full_name ?? null })
  )
}

/** The pre-filled draft, built from what the database holds now. */
export async function buildReminderDraft(db: Db, kind: ReminderKind, id: string, language: ReminderLanguage): Promise<Result<ReminderDraft>> {
  const target = await loadReminderTarget(db, kind, id)
  if (!target) return fail(UNKNOWN_TARGET)
  if (target.items.length === 0) return fail(NOTHING)
  const problem = emailProblem(target.email)
  if (problem) return fail(problem)
  const draft = renderReminderDraft({ kind, language, clientName: target.clientName, serviceEn: target.serviceEn, serviceVi: target.serviceVi, items: target.items })
  return { ok: true, value: { to: (target.email ?? '').trim(), ...draft } }
}

/**
 * Sends what staff wrote to the client's address as the database holds it (never one
 * from the browser), then logs the attempt. A failed log write is reported to the
 * console only: the email has already left.
 */
export async function sendDocumentReminder(
  db: Db,
  send: SendEmail,
  kind: ReminderKind,
  id: string,
  input: unknown,
  origin: string
): Promise<Result<{ to: string }>> {
  const parsed = parseReminderInput(input)
  if (!parsed.ok) return parsed
  const target = await loadReminderTarget(db, kind, id)
  if (!target) return fail(UNKNOWN_TARGET)
  const problem = emailProblem(target.email)
  if (problem) return fail(problem)
  const to = (target.email ?? '').trim()

  const { language, body } = parsed.value
  const email = renderReminderEmail({ ...parsed.value, portalUrl: reminderPortalUrl(origin, kind, id, language) })
  const sent = await send({ to, ...email })

  const { error } = await db.from('document_reminders').insert({
    [column(kind)]: id,
    to_email: to,
    language,
    subject: email.subject,
    body,
    status: sent.ok ? 'sent' : 'failed',
    error: sent.ok ? null : sent.error.slice(0, 500),
  })
  if (error) console.error('[documents] logging the reminder failed', error.message)

  return sent.ok ? { ok: true, value: { to } } : fail(`The email could not be sent: ${sent.error}`)
}

/** What the Documents card needs: how much is owed, why sending is blocked, and the history. */
export async function loadReminderPanel(db: Db, kind: ReminderKind, id: string): Promise<ReminderPanel | null> {
  const [target, reminders] = await Promise.all([loadReminderTarget(db, kind, id), listReminders(db, kind, id)])
  if (!target) return null
  const problem = target.items.length === 0 ? NOTHING : emailProblem(target.email)
  return { outstanding: target.items.length, problem, reminders }
}
