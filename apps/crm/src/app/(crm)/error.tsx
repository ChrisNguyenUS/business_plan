'use client'

import { vi } from '@/i18n/vi'

/** A failed Supabase read in any (crm) page lands here instead of a blank screen. */
export default function CrmError({ reset }: { error: Error; reset: () => void }) {
  return (
    <div className="flex flex-col items-center gap-3 rounded-xl border border-neutral-200 bg-white p-8 text-center">
      <p>{vi.errors.loadFailed}</p>
      <button type="button" onClick={reset} className="min-h-11 rounded-lg bg-violet-600 px-4 text-sm font-medium text-white hover:bg-violet-700">{vi.errors.retry}</button>
    </div>
  )
}
