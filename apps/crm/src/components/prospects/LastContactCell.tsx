import { Clock, PhoneCall, PhoneOff, UserRoundX } from 'lucide-react'
import type { LastContact, Temperature } from '@/lib/crm/last-contact'
import { vi } from '@/i18n/vi'

/** Lead temperature colours: green active · yellow needs attention · orange getting cold · red cold · gray never contacted. */
export const TEMP_TEXT: Record<Temperature, string> = {
  active: 'text-emerald-700', attention: 'text-amber-700', cooling: 'text-orange-700', cold: 'text-red-700', never: 'text-neutral-500',
}
export const TEMP_DOT: Record<Temperature, string> = {
  active: 'bg-emerald-500', attention: 'bg-amber-400', cooling: 'bg-orange-500', cold: 'bg-red-500', never: 'bg-neutral-300',
}
const TEMP_BADGE: Record<Temperature, string> = {
  active: 'bg-emerald-50 text-emerald-600', attention: 'bg-amber-50 text-amber-600', cooling: 'bg-orange-50 text-orange-600', cold: 'bg-red-50 text-red-600', never: 'bg-neutral-100 text-neutral-400',
}
const ICON = { active: PhoneCall, attention: Clock, cooling: Clock, cold: PhoneOff, never: UserRoundX } as const

/** "3 ngày trước" over "16/12/2026 14:20", tinted by lead temperature. The tooltip names the level in words. */
export function LastContactCell({ last, compact = false }: { last: LastContact; compact?: boolean }) {
  const Icon = ICON[last.temperature]
  const label = vi.lastContact.level[last.temperature]
  if (compact) {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs" title={label}>
        <span className={`size-2 rounded-full ${TEMP_DOT[last.temperature]}`} aria-hidden />
        <span className="text-neutral-500">{vi.lastContact.short}</span>
        <span className={`font-medium ${TEMP_TEXT[last.temperature]}`}>{last.relative}</span>
        <span className="sr-only">({label})</span>
      </span>
    )
  }
  return (
    <span className="flex min-w-0 items-center gap-2.5" title={label}>
      <span className={`flex size-8 shrink-0 items-center justify-center rounded-full ${TEMP_BADGE[last.temperature]}`}>
        <Icon className="size-4" aria-hidden />
      </span>
      <span className="min-w-0">
        <span className={`block truncate text-sm font-medium ${TEMP_TEXT[last.temperature]}`}>{last.relative}</span>
        {last.exact && <span className="block truncate text-xs tabular-nums text-neutral-500">{last.exact}</span>}
        <span className="sr-only">{label}</span>
      </span>
    </span>
  )
}

/** The colour key under the chips. */
export function TemperatureLegend() {
  const levels = ['active', 'attention', 'cooling', 'cold'] as const
  return (
    <div className="flex flex-wrap items-center gap-x-5 gap-y-1.5 rounded-xl border border-neutral-200 bg-white px-4 py-2.5 text-xs text-neutral-600">
      <span className="font-medium text-neutral-800">{vi.lastContact.legendTitle}</span>
      {levels.map((t) => (
        <span key={t} className="inline-flex items-center gap-1.5">
          <span className={`size-2 rounded-full ${TEMP_DOT[t]}`} aria-hidden />
          {vi.lastContact.range[t]}: {vi.lastContact.level[t]}
        </span>
      ))}
    </div>
  )
}
