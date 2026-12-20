import { ChevronDown, Clock, Info, PhoneCall, PhoneOff, UserRoundX } from 'lucide-react'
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
const TEMP_PILL: Record<Temperature, string> = {
  active: 'bg-emerald-50 text-emerald-700', attention: 'bg-amber-50 text-amber-800', cooling: 'bg-orange-50 text-orange-700', cold: 'bg-red-50 text-red-700', never: 'bg-neutral-100 text-neutral-600',
}
const ICON = { active: PhoneCall, attention: Clock, cooling: Clock, cold: PhoneOff, never: UserRoundX } as const

const MUTED_TEXT = 'text-neutral-600'
const MUTED_DOT = 'bg-neutral-300'
const MUTED_BADGE = 'bg-neutral-100 text-neutral-400'

/**
 * "3 ngày trước" over "16/12/2026 14:20", tinted by lead temperature. The tooltip names the level in words.
 * `closed` (signed / lost): no temperature colour, the customer no longer needs a call.
 */
export function LastContactCell({ last, compact = false, closed = false }: { last: LastContact; compact?: boolean; closed?: boolean }) {
  const Icon = closed ? PhoneCall : ICON[last.temperature]
  const label = closed ? '' : vi.lastContact.level[last.temperature]
  const text = closed ? MUTED_TEXT : TEMP_TEXT[last.temperature]
  if (compact) {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs" title={label || undefined}>
        <span className={`size-2 rounded-full ${closed ? MUTED_DOT : TEMP_DOT[last.temperature]}`} aria-hidden />
        <span className="text-neutral-500">{vi.lastContact.short}</span>
        <span className={`font-medium ${text}`}>{last.relative}</span>
        {label && <span className="sr-only">({label})</span>}
      </span>
    )
  }
  return (
    <span className="flex min-w-0 items-center gap-2.5" title={label || undefined}>
      <span className={`flex size-8 shrink-0 items-center justify-center rounded-full ${closed ? MUTED_BADGE : TEMP_BADGE[last.temperature]}`}>
        <Icon className="size-4" aria-hidden />
      </span>
      <span className="min-w-0">
        <span className={`block truncate text-sm font-medium ${text}`}>{last.relative}</span>
        {last.exact && <span className="block truncate text-xs tabular-nums text-neutral-500">{last.exact}</span>}
        {label && <span className="sr-only">{label}</span>}
      </span>
    </span>
  )
}

/** The colour key: collapsed by default, one line until opened. */
export function TemperatureLegend() {
  const levels = ['active', 'attention', 'cooling', 'cold', 'never'] as const
  return (
    <details className="group rounded-xl border border-neutral-200 bg-white text-sm">
      <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 px-4 font-medium text-neutral-800 [&::-webkit-details-marker]:hidden" aria-label={vi.lastContact.legendToggle}>
        {vi.lastContact.legendTitle}
        <Info className="size-4 text-neutral-400" aria-hidden />
        <ChevronDown className="ml-auto size-4 text-neutral-400 transition-transform group-open:rotate-180" aria-hidden />
      </summary>
      <div className="border-t border-neutral-100 px-4 pb-3 pt-2.5">
        <ul className="grid grid-cols-1 gap-x-5 gap-y-1.5 text-xs text-neutral-600 min-[380px]:grid-cols-2 md:flex md:flex-wrap">
          {levels.map((t) => (
            <li key={t} className="inline-flex items-center gap-1.5">
              <span className={`size-2 shrink-0 rounded-full ${TEMP_DOT[t]}`} aria-hidden />
              {vi.lastContact.range[t]}: {vi.lastContact.level[t]}
            </li>
          ))}
        </ul>
        <p className="mt-2 text-xs text-neutral-500">{vi.lastContact.legendHint}</p>
      </div>
    </details>
  )
}

/** One coloured badge on a mobile card: "72 ngày chưa liên hệ". Closed customers: gray, no temperature. */
export function TemperatureBadge({ last, closed = false }: { last: LastContact; closed?: boolean }) {
  const Icon = closed ? PhoneCall : ICON[last.temperature]
  return (
    <span className={`inline-flex max-w-full items-center gap-1.5 rounded-md px-2 py-1 text-xs font-medium whitespace-nowrap ${closed ? 'bg-neutral-100 text-neutral-600' : TEMP_PILL[last.temperature]}`} title={closed ? undefined : vi.lastContact.level[last.temperature]}>
      <Icon className="size-3.5 shrink-0" aria-hidden />
      <span className="truncate">{vi.lastContact.badge(last.days)}</span>
    </span>
  )
}
