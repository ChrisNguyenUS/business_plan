import type { CallStats } from '@/lib/crm/calls'
import { vi } from '@/i18n/vi'

/** "Gọi 3 · nghe máy 1". Nothing on screens that do not load calls, or for a customer with no phone and no call. */
export function CallCount({ calls, hasPhone }: { calls?: CallStats; hasPhone: boolean }) {
  if (!calls || (calls.total === 0 && !hasPhone)) return null
  return <span className={`mt-0.5 block truncate text-xs tabular-nums ${calls.reached > 0 ? 'text-brand-700' : 'text-neutral-500'}`}>{vi.calls.summary(calls.total, calls.reached)}</span>
}
