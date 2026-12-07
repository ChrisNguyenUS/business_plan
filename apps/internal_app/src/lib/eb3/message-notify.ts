// apps/internal_app/src/lib/eb3/message-notify.ts
import type { SupabaseClient } from '@supabase/supabase-js'
import type { SendEmail } from '@/lib/jobs/mailer'
import { renderMessageEmail } from './message-email'
import { SKIP_NO_EMAIL, SKIP_UNREAD, setEmailStatus, threadColumn, type EmailStatus, type ThreadKind } from './messages-db'

export interface NotifyDeps {
  db: SupabaseClient
  send: SendEmail
  origin: string
}

export interface NewStaffMessage {
  id: string
  kind: ThreadKind
  threadId: string
  createdAt: string
}

type Outcome = { status: EmailStatus; error: string | null }

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

// PostgREST timestamps share one format and Postgres drops trailing zeros, so string
// order matches time order ('+' < '.' < digits). Ties fall back to id order.
const isEarlier = (a: { id: string; created_at: string }, b: { id: string; createdAt: string }) =>
  a.created_at < b.createdAt || (a.created_at === b.createdAt && a.id < b.id)

/** Email only for the first unread Manna message; never the message text. */
export async function decideEmail(deps: NotifyDeps, msg: NewStaffMessage): Promise<Outcome> {
  const unread = await deps.db
    .from('eb3_messages')
    .select('id, created_at')
    .eq(threadColumn(msg.kind), msg.threadId)
    .eq('sender', 'staff')
    .is('client_read_at', null)
  if (unread.error) return { status: 'failed', error: unread.error.message }
  const rows = (unread.data ?? []) as { id: string; created_at: string }[]
  if (rows.some((r) => r.id !== msg.id && isEarlier(r, msg))) return { status: 'skipped', error: SKIP_UNREAD }

  const owner =
    msg.kind === 'job'
      ? await deps.db.from('jobs').select('client:clients!jobs_client_id_fkey(email, first_name, last_name)').eq('id', msg.threadId).maybeSingle()
      : await deps.db.from('eb3_cases').select('client:clients!eb3_cases_client_id_fkey(email, first_name, last_name)').eq('id', msg.threadId).maybeSingle()
  if (owner.error) return { status: 'failed', error: owner.error.message }
  const client = (owner.data as { client: { email: string | null; first_name: string; last_name: string } | null } | null)?.client ?? null
  const to = client?.email?.trim() ?? ''
  if (!EMAIL.test(to)) return { status: 'skipped', error: SKIP_NO_EMAIL }

  const email = renderMessageEmail({
    clientName: [client?.first_name, client?.last_name].filter(Boolean).join(' '), origin: deps.origin,
    path: msg.kind === 'job' ? `/portal/services/${msg.threadId}` : '/portal/messages',
  })
  const sent = await deps.send({ to, ...email })
  return sent.ok ? { status: 'sent', error: null } : { status: 'failed', error: sent.error }
}

/** Runs after the response; records the outcome and never throws. */
export async function notifyClientOfMessage(deps: NotifyDeps, msg: NewStaffMessage): Promise<void> {
  let outcome: Outcome
  try {
    outcome = await decideEmail(deps, msg)
  } catch (error) {
    outcome = { status: 'failed', error: error instanceof Error ? error.message : 'Unknown error while sending.' }
  }
  try {
    const saved = await setEmailStatus(deps.db, msg.id, outcome.status, outcome.error)
    if (!saved.ok) console.error('[eb3] saving message email status failed', saved.error)
  } catch (error) {
    console.error('[eb3] saving message email status failed', error)
  }
}
