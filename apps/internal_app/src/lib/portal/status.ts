import type { InviteKind } from './invite-email'
import type { PortalAuthUser } from './invite'

export type PortalStatus = { state: 'none' } | { state: 'invited'; since: string | null } | { state: 'connected' }

export interface LatestInvite { kind: InviteKind; created_at: string; used_at: string | null; expires_at: string }

/** What the client page's Portal access block shows. Pure. */
export function portalStatus(
  clientUserId: string | null,
  user: PortalAuthUser | null,
  latest: LatestInvite | null,
  now: Date
): PortalStatus {
  if (clientUserId) {
    if (user && user.user_id === clientUserId && user.signed_in) return { state: 'connected' }
    return { state: 'invited', since: latest?.created_at ?? null }
  }
  if (latest && latest.kind === 'claim' && !latest.used_at && new Date(latest.expires_at) > now) {
    return { state: 'invited', since: latest.created_at }
  }
  return { state: 'none' }
}
