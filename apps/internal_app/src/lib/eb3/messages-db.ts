// apps/internal_app/src/lib/eb3/messages-db.ts
import type { SupabaseClient } from '@supabase/supabase-js'
import type { Result } from '@/lib/jobs/types'

// Staff side of eb3_messages (migration 029). Access is decided by RLS; clients never come here.

type Db = SupabaseClient
const fail = (error: string): { ok: false; error: string } => ({ ok: false, error })

export const MESSAGE_MAX = 4000
export const SKIP_UNREAD = 'Client had unread messages'
export const SKIP_NO_EMAIL = 'No email on file'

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
  caseId: string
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

/** Newest 200 messages of the case, oldest first. */
export async function listMessages(db: Db, caseId: string): Promise<Eb3Message[]> {
  const { data, error } = await db
    .from('eb3_messages')
    .select(COLUMNS)
    .eq('eb3_case_id', caseId)
    .order('created_at', { ascending: false })
    .limit(200)
  if (error) throw error
  return ((data ?? []) as unknown as Row[])
    .map(({ author, ...m }) => ({ ...m, author_name: m.sender === 'staff' ? staffFirstName(author) : null }))
    .reverse()
}

export async function insertStaffMessage(db: Db, caseId: string, body: string): Promise<Result<{ id: string; created_at: string }>> {
  const { data, error } = await db
    .from('eb3_messages')
    .insert({ eb3_case_id: caseId, sender: 'staff', body })
    .select('id, created_at')
    .single()
  if (error) return fail(error.message)
  const row = data as { id: string; created_at: string } | null
  if (!row) return fail('Could not save the message.')
  return { ok: true, value: row }
}

export async function markClientMessagesRead(db: Db, caseId: string): Promise<Result<number>> {
  const { data, error } = await db
    .from('eb3_messages')
    .update({ staff_read_at: new Date().toISOString() })
    .eq('eb3_case_id', caseId)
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

type InboxSource = {
  eb3_case_id: string
  body: string
  created_at: string
  case: { client: { first_name: string; last_name: string } | null } | null
}

function preview(body: string): string {
  const line = body.split('\n').map((l) => l.trim()).find((l) => l !== '') ?? ''
  return line.length > 120 ? `${line.slice(0, 120)}…` : line
}

/** Cases with unread client messages, newest message first. */
export async function listInbox(db: Db): Promise<InboxRow[]> {
  const { data, error } = await db
    .from('eb3_messages')
    .select(
      'eb3_case_id, body, created_at, case:eb3_cases!eb3_messages_eb3_case_id_fkey(client:clients!eb3_cases_client_id_fkey(first_name, last_name))',
    )
    .eq('sender', 'client')
    .is('staff_read_at', null)
    .order('created_at', { ascending: false })
    .limit(1000)
  if (error) throw error
  const byCase = new Map<string, InboxRow>()
  for (const row of (data ?? []) as unknown as InboxSource[]) {
    const seen = byCase.get(row.eb3_case_id)
    if (seen) {
      seen.unread += 1
      continue
    }
    const client = row.case?.client ?? null
    byCase.set(row.eb3_case_id, {
      caseId: row.eb3_case_id,
      clientName: client ? `${client.last_name}, ${client.first_name}` : 'Unknown client',
      unread: 1,
      lastAt: row.created_at,
      preview: preview(row.body),
    })
  }
  return [...byCase.values()]
}

export async function countUnreadClientMessages(db: Db): Promise<number> {
  const { count, error } = await db
    .from('eb3_messages')
    .select('id', { count: 'exact', head: true })
    .eq('sender', 'client')
    .is('staff_read_at', null)
  if (error) throw error
  return count ?? 0
}
