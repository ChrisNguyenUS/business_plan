'use client'

import { Button } from '@/components/ui/button'
import { useState, useTransition } from 'react'
import { approveDeletionRequest, rejectDeletionRequest } from '@/actions/deletion-requests'

/** Admin: approve (runs the delete/hide) or reject a pending request. */
export default function DecisionButtons({ requestId, action }: { requestId: string; action: string }) {
  const [rejecting, setRejecting] = useState(false)
  const [note, setNote] = useState('')
  const [message, setMessage] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null)
  const [pending, startTransition] = useTransition()

  function run(fn: () => ReturnType<typeof approveDeletionRequest>) {
    setMessage(null)
    startTransition(async () => {
      const result = await fn()
      if (!result.ok) {
        setMessage({ kind: 'error', text: result.error })
        return
      }
      // The row moves to History on revalidate and this component unmounts,
      // so an inline message would never be seen.
      if (result.value.emailError) {
        window.alert(`Done. The staff member was not emailed: ${result.value.emailError}`)
      }
    })
  }

  function approve() {
    if (!window.confirm(`${action}? This cannot be undone.`)) return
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
            Reject
          </Button>
          <Button variant="destructive" size="sm"
            type="button"
            onClick={approve}
            disabled={pending}
          >
            {pending ? 'Working…' : 'Approve'}
          </Button>
        </div>
      ) : (
        <div className="w-72 space-y-2">
          <textarea
            value={note}
            onChange={(e) => setNote(e.target.value)}
            maxLength={500}
            rows={2}
            placeholder="Optional note for the staff member"
            className="w-full rounded-md border border-line bg-background px-2.5 py-2 text-sm text-fg outline-none placeholder:text-fg-tertiary focus-visible:border-brand focus-visible:ring-2 focus-visible:ring-ring/30"
          />
          <div className="flex justify-end gap-2">
            <Button variant="ghost" size="sm"
              type="button"
              onClick={() => setRejecting(false)}
              disabled={pending}
            >
              Cancel
            </Button>
            <Button size="sm"
              type="button"
              onClick={() => run(() => rejectDeletionRequest(requestId, note))}
              disabled={pending}
            >
              {pending ? 'Working…' : 'Reject request'}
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
