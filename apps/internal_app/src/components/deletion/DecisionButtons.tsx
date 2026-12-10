'use client'

import { Button } from '@/components/ui/button'
import { useState, useTransition } from 'react'
import { approveDeletionRequest, rejectDeletionRequest } from '@/actions/deletion-requests'
import { useT, useErr } from '@/i18n/client'

/** Admin: approve (runs the delete/hide) or reject a pending request. */
export default function DecisionButtons({ requestId, action }: { requestId: string; action: string }) {
  const t = useT().deletion.decision
  const tr = useErr()
  const [rejecting, setRejecting] = useState(false)
  const [note, setNote] = useState('')
  const [message, setMessage] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null)
  const [pending, startTransition] = useTransition()

  function run(fn: () => ReturnType<typeof approveDeletionRequest>) {
    setMessage(null)
    startTransition(async () => {
      const result = await fn()
      if (!result.ok) {
        setMessage({ kind: 'error', text: tr(result.error) })
        return
      }
      // The row moves to History on revalidate and this component unmounts,
      // so an inline message would never be seen.
      if (result.value.emailError) {
        window.alert(t.notEmailed(result.value.emailError))
      }
    })
  }

  function approve() {
    if (!window.confirm(t.confirm(action))) return
    run(() => approveDeletionRequest(requestId))
  }

  return (
    <div className="flex flex-col items-end gap-2">
      {!rejecting ? (
        <div className="flex gap-2">
          <Button variant="outline" size="sm"
            type="button"
            onClick={() => setRejecting(true)}
            disabled={pending}
          >
            {t.reject}
          </Button>
          <Button variant="destructive" size="sm"
            type="button"
            onClick={approve}
            disabled={pending}
          >
            {pending ? t.working : t.approve}
          </Button>
        </div>
      ) : (
        <div className="w-72 space-y-2">
          <textarea
            value={note}
            onChange={(e) => setNote(e.target.value)}
            maxLength={500}
            rows={2}
            placeholder={t.notePlaceholder}
            className="w-full rounded-md border border-line bg-background px-2.5 py-2 text-sm text-fg outline-none placeholder:text-fg-tertiary focus-visible:border-brand focus-visible:ring-2 focus-visible:ring-ring/30"
          />
          <div className="flex justify-end gap-2">
            <Button variant="ghost" size="sm"
              type="button"
              onClick={() => setRejecting(false)}
              disabled={pending}
            >
              {t.cancel}
            </Button>
            <Button size="sm"
              type="button"
              onClick={() => run(() => rejectDeletionRequest(requestId, note))}
              disabled={pending}
            >
              {pending ? t.working : t.rejectRequest}
            </Button>
          </div>
        </div>
      )}
      {message && (
        <p className={`text-xs max-w-xs text-right ${message.kind === 'error' ? 'text-red-600' : 'text-primary'}`}>
          {message.text}
        </p>
      )}
    </div>
  )
}
