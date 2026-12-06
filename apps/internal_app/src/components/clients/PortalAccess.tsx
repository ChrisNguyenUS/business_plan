'use client'

import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { disconnectPortal, inviteToPortal } from '@/actions/portal'
import type { Result } from '@/lib/jobs/types'
import type { PortalStatus } from '@/lib/portal/status'
import { formatDate } from '@/lib/utils'

const SENT = {
  set_password_sent: 'Invite sent. The client sets a password from the email.',
  claim_sent: 'Invite sent. The client signs in from the email to see their file.',
} as const

export function PortalAccess({ clientId, status, isAdmin }: { clientId: string; status: Result<PortalStatus>; isAdmin: boolean }) {
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState<{ tone: 'ok' | 'error'; text: string } | null>(null)

  async function run(action: () => Promise<Result<string | null>>, ok: (value: string | null) => string) {
    if (busy) return
    setBusy(true)
    setMessage(null)
    const result = await action()
    setBusy(false)
    setMessage(result.ok ? { tone: 'ok', text: ok(result.value) } : { tone: 'error', text: result.error })
  }

  const invite = () => run(() => inviteToPortal(clientId), (v) => SENT[v as keyof typeof SENT] ?? 'Invite sent.')
  const disconnect = () => run(() => disconnectPortal(clientId), () => 'Disconnected.')

  return (
    <div className="rounded-lg border border-line bg-background px-4 py-3">
      <p className="mb-1.5 text-xs text-fg-tertiary">Portal access</p>
      {!status.ok ? (
        <p className="text-sm text-fg-secondary">{status.error}</p>
      ) : (
        <div className="flex flex-wrap items-center gap-3">
          <span className="text-sm font-medium text-fg">
            {status.value.state === 'none' && 'Not invited'}
            {status.value.state === 'invited' &&
              `Invited${status.value.since ? ` ${formatDate(status.value.since)}` : ''}`}
            {status.value.state === 'connected' && 'Connected'}
          </span>
          {status.value.state === 'none' && (
            <Button size="sm" variant="outline" disabled={busy} onClick={invite}>Invite to portal</Button>
          )}
          {status.value.state === 'invited' && (
            <Button size="sm" variant="outline" disabled={busy} onClick={invite}>Resend</Button>
          )}
          {status.value.state !== 'none' && isAdmin && (
            <Button size="sm" variant="ghost" disabled={busy} onClick={disconnect}>Disconnect</Button>
          )}
        </div>
      )}
      {message && (
        <p role={message.tone === 'error' ? 'alert' : 'status'} className={`mt-2 text-xs ${message.tone === 'error' ? 'text-red-600' : 'text-fg-secondary'}`}>
          {message.text}
        </p>
      )}
    </div>
  )
}
