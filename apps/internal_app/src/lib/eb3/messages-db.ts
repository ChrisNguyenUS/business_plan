// apps/internal_app/src/lib/eb3/messages-db.ts
import type { SupabaseClient } from '@supabase/supabase-js'
import type { Result } from '@/lib/jobs/types'
import { SERVICE_LABELS } from '@/lib/jobs/filters'

// Staff side of eb3_messages (migrations 029, 032): EB-3 case and job conversations. Access is decided by RLS; clients never come here.

type Db = SupabaseClient
const fail = (error: string): { ok: false; error: string } => ({ ok: false, error })

export const MESSAGE_MAX = 4000
export const SKIP_UNREAD = 'Client had unread messages'
export const SKIP_NO_EMAIL = 'No email on file'

export type ThreadKind = 'eb3' | 'job'

/** The column that ties a message to its conversation. */
export function threadColumn(kind: ThreadKind): 'eb3_case_id' | 'job_id' {
  return kind === 'job' ? 'job_id' : 'eb3_case_id'
}

export type EmailStatus = 'sent' | 'skipped' | 'failed'

export interface Eb3Message {
  id: string
  sender: 'client' | 'staff'
  body: string
  created_at: string
  client_read_at: string | null
  staff_read_at: string | null
  email_status: EmailStatus | null
  email_error: string | null
  /** Staff member's first name (fallback: first word of full name, then "Manna"); null on client messages. */
  author_name: string | null
}

export interface InboxRow {
  key: string
  kind: ThreadKind
  href: string
  label: string
  clientName: string
  unread: number
  lastAt: string
  preview: string
}

type Author = { first_name: string | null; full_name: string | null } | null
type Row = Omit<Eb3Message, 'author_name'> & { author: Author }

const COLUMNS =
  'id, sender, body, created_at, client_read_at, staff_read_at, email_status, email_error, author:profiles!eb3_messages_author_id_fkey(first_name, full_name)'

function staffFirstName(author: Author): string {
  const first = author?.first_name?.trim()
  if (first) return first
  const word = author?.full_name?.trim().split(/\s+/)[0]
  return word || 'Manna'
}

export function checkBody(raw: unknown): Result<string> {
  const body = typeof raw === 'string' ? raw.trim() : ''
  if (body.length === 0) return fail('Write a message first.')
  // Code points, like Postgres char_length (an emoji counts once).
  if ([...body].length > MESSAGE_MAX) return fail(`The message is too long (at most ${MESSAGE_MAX} characters).`)
  return { ok: true, value: body }
}

/** Newest 200 messages of the conversation, oldest first. */
export async function listMessages(db: Db, id: string, kind: ThreadKind = 'eb3'): Promise<Eb3Message[]> {
  const { data, error } = await db
    .from('eb3_messages')
    .select(COLUMNS)
    .eq(threadColumn(kind), id)
    .order('created_at', { ascending: false })
    .limit(200)
  if (error) throw error
  return ((data ?? []) as unknown as Row[])
    .map(({ author, ...m }) => ({ ...m, author_name: m.sender === 'staff' ? staffFirstName(author) : null }))
    .reverse()
}

export async function insertStaffMessage(db: Db, id: string, body: string, kind: ThreadKind = 'eb3'): Promise<Result<{ id: string; created_at: string }>> {
  const { data, error } = await db
    .from('eb3_messages')
    .insert({ [threadColumn(kind)]: id, sender: 'staff', body })
    .select('id, created_at')
    .single()
  if (error) return fail(error.message)
  const row = data as { id: string; created_at: string } | null
  if (!row) return fail('Could not save the message.')
  return { ok: true, value: row }
}

export async function markClientMessagesRead(db: Db, id: string, kind: ThreadKind = 'eb3'): Promise<Result<number>> {
  const { data, error } = await db
    .from('eb3_messages')
    .update({ staff_read_at: new Date().toISOString() })
    .eq(threadColumn(kind), id)
    .eq('sender', 'client')
    .is('staff_read_at', null)
    .select('id')
  if (error) return fail(error.message)
  return { ok: true, value: ((data ?? []) as unknown[]).length }
}

export async function setEmailStatus(db: Db, messageId: string, status: EmailStatus, error: string | null): Promise<Result<null>> {
  const { data, error: dbError } = await db
    .from('eb3_messages')
    .update({ email_status: status, email_error: error === null ? null : Array.from(error).slice(0, 500).join('') })
    .eq('id', messageId)
    .select('id')
  if (dbError) return fail(dbError.message)
  if (((data ?? []) as unknown[]).length === 0) return fail('Message not found.')
  return { ok: true, value: null }
}

type Person = { first_name: string; last_name: string } | null
type InboxSource = {
  eb3_case_id: string | null
  job_id: string | null
  body: string
  created_at: string
  case: { client: Person } | null
  job: { service_type: string; description: string | null; template: { title_en: string } | null; client: Person } | null
}

function jobLabel(job: InboxSource['job']): string {
  if (!job) return 'Service'
  return job.template?.title_en || job.description?.trim() || (SERVICE_LABELS as Record<string, string>)[job.service_type] || 'Service'
}

function preview(body: string): string {
  const line = body.split('\n').map((l) => l.trim()).find((l) => l !== '') ?? ''
  return line.length > 120 ? `${line.slice(0, 120)}…` : line
}

/** EB-3 cases and jobs with unread client messages, newest message first. */
export async function listInbox(db: Db): Promise<InboxRow[]> {
  const { data, error } = await db
    .from('eb3_messages')
    .select(
      'eb3_case_id, job_id, body, created_at, ' +
        'case:eb3_cases!eb3_messages_eb3_case_id_fkey(client:clients!eb3_cases_client_id_fkey(first_name, last_name)), ' +
        'job:jobs!eb3_messages_job_id_fkey(service_type, description, template:job_templates!jobs_template_key_fkey(title_en), client:clients!jobs_client_id_fkey(first_name, last_name))',
    )
    .eq('sender', 'client')
    .is('staff_read_at', null)
    .order('created_at', { ascending: false })
    .limit(1000)
  if (error) throw error
  const byThread = new Map<string, InboxRow>()
  for (const row of (data ?? []) as unknown as InboxSource[]) {
    const kind: ThreadKind | null = row.eb3_case_id ? 'eb3' : row.job_id ? 'job' : null
    if (!kind) continue
    // RLS hid the job from this caller (non-admin staff): they cannot open it, so it is not theirs to see.
    if (kind === 'job' && !row.job) continue
    const id = (kind === 'eb3' ? row.eb3_case_id : row.job_id) as string
    const key = `${kind}:${id}`
    const seen = byThread.get(key)
    if (seen) {
      seen.unread += 1
      continue
    }
    const client = kind === 'eb3' ? row.case?.client ?? null : row.job?.client ?? null
    byThread.set(key, {
      key,
      kind,
      href: kind === 'eb3' ? `/eb3/${id}` : `/jobs/${id}`,
      label: kind === 'eb3' ? 'EB-3' : jobLabel(row.job),
      clientName: client ? `${client.last_name}, ${client.first_name}` : 'Unknown client',
      unread: 1,
      lastAt: row.created_at,
      preview: preview(row.body),
    })
  }
  return [...byThread.values()]
}

/** Unread client messages staff can open: EB-3 rows, plus job rows whose job RLS lets the caller read. */
export async function countUnreadClientMessages(db: Db): Promise<number> {
  const eb3 = await db
    .from('eb3_messages')
    .select('id', { count: 'exact', head: true })
    .not('eb3_case_id', 'is', null)
    .eq('sender', 'client')
    .is('staff_read_at', null)
  if (eb3.error) throw eb3.error
  // !inner drops rows whose job is hidden from this caller by RLS.
  const jobs = await db
    .from('eb3_messages')
    .select('id, job:jobs!eb3_messages_job_id_fkey!inner(id)', { count: 'exact', head: true })
    .not('job_id', 'is', null)
    .eq('sender', 'client')
    .is('staff_read_at', null)
  if (jobs.error) throw jobs.error
  return (eb3.count ?? 0) + (jobs.count ?? 0)
}
