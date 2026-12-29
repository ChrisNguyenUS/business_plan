// apps/crm/src/lib/crm/errors.ts
import { vi } from '@/i18n/vi'

// Raised by migrations 038/039/040/041 (RAISE EXCEPTION '<key>'). Order matters: the
// specific keys before the generic SQLSTATE fallbacks.
const BY_MESSAGE: [string, string][] = [
  ['crm_signed_only_by_convert', vi.errors.useConvert],
  ['crm_use_convert', vi.errors.useConvert],
  ['crm_unsign_admin_only', vi.errors.unsignAdminOnly],
  ['crm_owner_admin_only', vi.errors.ownerAdminOnly],
  ['crm_already_claimed', vi.errors.alreadyClaimed],
  ['crm_follow_up_date', vi.errors.followUpDate],
  ['crm_children_invalid', vi.errors.children],
  ['prospect_lost', vi.errors.prospectLost],
  ['crm_not_found', vi.errors.notFound],
  ['not_found', vi.errors.notFound],
  ['crm_push_no_device', vi.push.noDevice],
  ['not_allowed', vi.errors.forbidden],
  ['bad_input', vi.errors.invalid],
]

export function dbErrorMessage(error: { code?: string; message?: string } | null | undefined): string {
  if (!error) return vi.errors.generic
  const msg = error.message ?? ''
  for (const [key, text] of BY_MESSAGE) if (msg.includes(key)) return text
  if (error.code === '42501') return vi.errors.forbidden
  if (error.code === '23503') return vi.errors.stale // a referenced prospect or owner is gone
  if (['23514', '22023', '23502', '22007', '22008', '22P02'].includes(error.code ?? '')) return vi.errors.invalid
  return vi.errors.generic
}
