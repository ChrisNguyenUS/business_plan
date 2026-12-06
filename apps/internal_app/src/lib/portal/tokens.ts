import { createHash, randomBytes } from 'node:crypto'

/** 32 random bytes, base64url: what a claim link carries. Only its hash is stored. */
export function newInviteToken(): string {
  return randomBytes(32).toString('base64url')
}

/** Same as Postgres encode(sha256(convert_to(token, 'UTF8')), 'hex') in migration 025. */
export function hashInviteToken(token: string): string {
  return createHash('sha256').update(token, 'utf8').digest('hex')
}
