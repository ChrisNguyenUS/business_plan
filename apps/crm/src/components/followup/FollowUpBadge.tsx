import type { FollowUp } from '@/lib/followup/status'
import { vi } from '@/i18n/vi'

const TEXT = { red: 'text-red-600', yellow: 'text-amber-700', ok: 'text-emerald-700' } as const
const DOT = { red: 'bg-red-500', yellow: 'bg-amber-400', ok: 'bg-emerald-500' } as const

/** Coloured dot + "Đỏ · 6 ngày". Renders nothing for closed prospects. */
export function FollowUpBadge({ follow }: { follow: FollowUp }) {
  if (follow.level === 'none') return null
  const label = follow.reason === 'stale' || follow.reason === 'fresh' || follow.reason === 'closed' ? `${follow.days} ngày` : vi.followReason[follow.reason]
  return (
    <span className={`inline-flex items-center gap-1.5 text-xs font-medium whitespace-nowrap ${TEXT[follow.level]}`}>
      <span className={`size-2 rounded-full ${DOT[follow.level]}`} aria-hidden />
      {vi.follow[follow.level]} · {label}
    </span>
  )
}
