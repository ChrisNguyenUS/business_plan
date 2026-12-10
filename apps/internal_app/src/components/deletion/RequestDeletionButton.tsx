'use client'

import { Button } from '@/components/ui/button'
import { EyeOff, Trash2 } from 'lucide-react'
import { useState, useTransition } from 'react'
import { requestDeletion } from '@/actions/deletion-requests'
import { useT, useErr } from '@/i18n/client'
import { actionLabel, type EntityType } from '@/lib/deletion/requests'

/** Staff: ask an admin to delete (or, for a lead, hide) this item. */
export default function RequestDeletionButton({
  entityType,
  entityId,
  alreadyPending,
}: {
  entityType: EntityType
  entityId: string
  /** Stays mounted while pending so its "sent" message survives the page refresh. */
  alreadyPending: boolean
}) {
  const t = useT().deletion
  const tr = useErr()
  const [open, setOpen] = useState(false)
  const [reason, setReason] = useState('')
  const [message, setMessage] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null)
  const [pending, startTransition] = useTransition()
  const label = entityType === 'lead' ? t.request.requestHide : t.request.requestDeletion

  function submit() {
    setMessage(null)
    startTransition(async () => {
      const result = await requestDeletion({ entityType, entityId, reason })
      if (!result.ok) {
        setMessage({ kind: 'error', text: tr(result.error) })
        return
      }
      setOpen(false)
      setReason('')
      setMessage({
        kind: 'ok',
        text: result.value.emailError
          ? t.request.saved(result.value.emailError)
          : t.request.sent,
      })
    })
  }

  if (alreadyPending && !message) return null

  return (
    <div className="relative flex flex-col items-end gap-2">
      {!alreadyPending && (
        <Button variant="destructive" size="sm"
          type="button"
          onClick={() => setOpen(true)}
        >
          {entityType === 'lead' ? (
            <EyeOff className="size-3.5" aria-hidden />
          ) : (
            <Trash2 className="size-3.5" aria-hidden />
          )}
          {label}
        </Button>
      )}
      {open && (
        <div className="absolute right-0 top-full z-50 mt-1 w-80 bg-background rounded-lg border border-line p-3 space-y-2 shadow-lg">
          <p className="text-xs font-semibold text-fg-secondary">
            {t.request.why(t.actions[entityType] ?? actionLabel(entityType))}
          </p>
          <textarea
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            maxLength={500}
            rows={3}
            className="w-full rounded-md border border-line bg-background px-2.5 py-2 text-sm text-fg outline-none placeholder:text-fg-tertiary focus-visible:border-brand focus-visible:ring-2 focus-visible:ring-ring/30"
            placeholder={t.request.placeholder}
          />
          <div className="flex justify-end gap-2">
            <Button variant="ghost" size="sm"
              type="button"
              onClick={() => setOpen(false)}
              disabled={pending}
            >
              {t.request.cancel}
            </Button>
            <Button size="sm"
              type="button"
              onClick={submit}
              disabled={pending || !reason.trim()}
            >
              {pending ? t.request.sending : t.request.send}
            </Button>
          </div>
        </div>
      )}
      {message && (
        <p className={`absolute right-0 top-full z-50 mt-1 w-64 rounded-md border border-line bg-background px-2 py-1 shadow-md text-xs text-right ${message.kind === 'error' ? 'text-red-600' : 'text-primary'}`}>
          {message.text}
        </p>
      )}
    </div>
  )
}
