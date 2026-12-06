import type { PortalCopy } from './copy';

export type ClaimResult = 'ok' | 'invalid' | 'expired' | 'email_mismatch' | 'already_linked';
const KNOWN: ClaimResult[] = ['ok', 'invalid', 'expired', 'email_mismatch', 'already_linked'];

/** claim_portal_invite (migration 025) answers; anything unexpected is "invalid". */
export function toClaimResult(raw: unknown): ClaimResult {
  return KNOWN.includes(raw as ClaimResult) ? (raw as ClaimResult) : 'invalid';
}

export function claimMessage(result: Exclude<ClaimResult, 'ok'>, copy: PortalCopy): string {
  return {
    invalid: copy.claim.invalid,
    expired: copy.claim.expired,
    email_mismatch: copy.claim.mismatch,
    already_linked: copy.claim.alreadyLinked,
  }[result];
}
