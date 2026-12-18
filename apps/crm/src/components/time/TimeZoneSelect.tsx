'use client'

import { useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { Globe } from 'lucide-react'
import { setMyTimezone } from '@/actions/me'
import { TIMEZONES, type TimeZone } from '@/lib/crm/stages'
import { toast } from '@/components/ui/toaster'
import { useTimeZone } from './TimeZoneContext'
import { vi } from '@/i18n/vi'
import { actionErrorMessage } from '@/lib/crm/action-error'

/** Each staff member picks the zone every time in the CRM is shown and typed in. */
export function TimeZoneSelect({ className = '', compact = false }: { className?: string; compact?: boolean }) {
  const tz = useTimeZone()
  const router = useRouter()
  const [pending, startTransition] = useTransition()
  return (
    <label className={`flex items-center gap-1.5 text-xs text-neutral-500 ${className}`}>
      <Globe className="size-3.5 shrink-0" aria-hidden />
      <span className="sr-only">{vi.timezoneLabel}</span>
      <select
        value={tz}
        disabled={pending}
        aria-label={vi.timezoneLabel}
        onChange={(e) => {
          const next = e.target.value as TimeZone
          startTransition(async () => {
            try {
              const r = await setMyTimezone(next)
              if (!r.ok) toast('error', r.error)
              else router.refresh()
            } catch (err) {
              toast('error', actionErrorMessage(err))
            }
          })
        }}
        className="min-h-9 min-w-0 flex-1 rounded-md border border-neutral-200 bg-white px-2 text-xs text-neutral-700"
      >
        {TIMEZONES.map((z) => <option key={z} value={z}>{compact ? vi.timezoneShort[z] : vi.timezone[z]}</option>)}
      </select>
    </label>
  )
}
