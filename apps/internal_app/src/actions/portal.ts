'use server'

import { revalidatePath } from 'next/cache'
import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { getCurrentAdminId } from '@/lib/auth/is-admin'
import { isUuid } from '@/lib/jobs/validation'
import type { Result } from '@/lib/jobs/types'
import { inviteClientToPortal, INVITE_MESSAGES, normalizeEmail, NOT_SET_UP, type InviteClient, type InviteOutcome } from '@/lib/portal/invite'
import { buildInviteDeps, closeInvites, findPortalUser, findPortalUserById, latestInvite } from '@/lib/portal/invite-deps'
import { portalStatus, type PortalStatus } from '@/lib/portal/status'

// Client portal access (tracker slice 3). Reads and the link itself go through
// the staff session, so RLS still decides who may touch a client; the service
// role is used only for auth accounts and the invites table.

const UNKNOWN = 'Unknown client.'

async function readClient(id: string): Promise<InviteClient | null> {
  const supabase = await createClient()
  const { data } = await supabase
    .from('clients')
    .select('id, first_name, last_name, email, user_id')
    .eq('id', id)
    .maybeSingle()
  return (data as InviteClient | null) ?? null
}

export async function getPortalAccess(clientId: string): Promise<Result<PortalStatus>> {
  if (!isUuid(clientId)) return { ok: false, error: UNKNOWN }
  const admin = createAdminClient()
  if (!admin) return { ok: false, error: NOT_SET_UP }
  const client = await readClient(clientId)
  if (!client) return { ok: false, error: UNKNOWN }

  // A linked client: judge the account it is linked to, not whoever owns the
  // client's current email (staff may have fixed a typo since).
  const email = normalizeEmail(client.email)
  const [user, latest] = await Promise.all([
    client.user_id
      ? findPortalUserById(admin, client.user_id)
      : email
        ? findPortalUser(admin, email)
        : Promise.resolve({ ok: true as const, value: null }),
    latestInvite(admin, clientId),
  ])
  if (!user.ok || !latest.ok) return { ok: false, error: INVITE_MESSAGES.failed }
  return { ok: true, value: portalStatus(client.user_id, user.value, latest.value, new Date()) }
}

export async function inviteToPortal(clientId: unknown): Promise<Result<InviteOutcome>> {
  if (!isUuid(clientId)) return { ok: false, error: UNKNOWN }
  const admin = createAdminClient()
  if (!admin) return { ok: false, error: NOT_SET_UP }
  const client = await readClient(clientId)
  if (!client) return { ok: false, error: UNKNOWN }

  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  const result = await inviteClientToPortal(client, buildInviteDeps(supabase, admin, user?.id ?? null))
  revalidatePath(`/clients/${clientId}`)
  return result
}

export async function disconnectPortal(clientId: unknown): Promise<Result<null>> {
  if (!isUuid(clientId)) return { ok: false, error: UNKNOWN }
  if (!(await getCurrentAdminId())) return { ok: false, error: 'Only an admin can disconnect the portal.' }
  const admin = createAdminClient()
  if (!admin) return { ok: false, error: NOT_SET_UP }

  const supabase = await createClient()
  // portal_disconnected_at stops Google auto-link from linking it straight back.
  const { data, error } = await supabase
    .from('clients')
    .update({ user_id: null, portal_disconnected_at: new Date().toISOString() })
    .eq('id', clientId)
    .select('id')
  if (error || !data?.length) return { ok: false, error: "Couldn't disconnect. Try again." }
  const closed = await closeInvites(admin, clientId, new Date())
  if (!closed.ok) return { ok: false, error: "Disconnected, but old invite links couldn't be closed. Try again." }
  revalidatePath(`/clients/${clientId}`)
  return { ok: true, value: null }
}
