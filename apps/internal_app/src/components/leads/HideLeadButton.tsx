'use client'

import { Eye, EyeOff } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { useState, useTransition } from 'react'
import { setLeadHidden } from '@/actions/leads'
import { useT, useErr } from '@/i18n/client'

/** Admin-only toggle on the lead page. Hiding keeps the N400Ready account. */
export default function HideLeadButton({
  userId,
  hidden,
}: {
  userId: string
  hidden: boolean
}) {
  const t = useT().leads.detail
  const tr = useErr()
  const [error, setError] = useState<string | null>(null)
  const [pending, startTransition] = useTransition()

  function toggle() {
    if (
      !hidden &&
      !window.confirm(t.confirmHide)
    ) {
      return
    }
    setError(null)
    startTransition(async () => {
      const result = await setLeadHidden(userId, !hidden)
      if (!result.ok) setError(tr(result.error))
    })
  }

  return (
    <div className="relative flex flex-col items-end gap-1">
      <Button variant="outline" size="sm" type="button" onClick={toggle} disabled={pending}>
        {hidden ? <Eye aria-hidden /> : <EyeOff aria-hidden />}
        {pending ? t.saving : hidden ? t.unhide : t.hide}
      </Button>
      {error && <p className="absolute right-0 top-full z-50 mt-1 w-64 rounded-md border border-line bg-background px-2 py-1 shadow-md text-xs text-red-600 text-right">{error}</p>}
    </div>
  )
}
