'use client'

import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { disconnectPortal, inviteToPortal } from '@/actions/portal'
import type { Result } from '@/lib/jobs/types'
import type { PortalStatus } from '@/lib/portal/status'
import { useLang, useT, useErr } from '@/i18n/client'
import { formatDate, toAppDate } from '@/i18n/format'

export function PortalAccess({ clientId, status, isAdmin }: { clientId: string; status: Result<PortalStatus>; isAdmin: boolean }) {
  const t = useT().clients.portal
  const tr = useErr()
  const lang = useLang()
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState<{ tone: 'ok' | 'error'; text: string } | null>(null)

  async function run(action: () => Promise<Result<string | null>>, ok: (value: string | null) => string) {
    if (busy) return
    setBusy(true)
    setMessage(null)
    const result = await action()
    setBusy(false)
    setMessage(result.ok ? { tone: 'ok', text: ok(result.value) } : { tone: 'error', text: tr(result.error) })
  }

  const invite = () => run(() => inviteToPortal(clientId), (v) =>
    v === 'set_password_sent' ? t.setPasswordSent : v === 'claim_sent' ? t.claimSent : t.sent)
  const disconnect = () => run(() => disconnectPortal(clientId), () => t.disconnected)

  return (
    <div className="rounded-lg border border-line bg-background px-4 py-3">
      <p className="mb-1.5 text-xs text-fg-tertiary">{t.title}</p>
      {!status.ok ? (
        <p className="text-sm text-fg-secondary">{tr(status.error)}</p>
      ) : (
        <div className="flex flex-wrap items-center gap-3">
          <span className="text-sm font-medium text-fg">
            {status.value.state === 'none' && t.notInvited}
            {status.value.state === 'invited' &&
              t.invited(status.value.since ? formatDate(toAppDate(status.value.since), lang) : null)}
            {status.value.state === 'connected' && t.connected}
          </span>
          {status.value.state === 'none' && (
            <Button size="sm" variant="outline" disabled={busy} onClick={invite}>{t.invite}</Button>
          )}
          {status.value.state === 'invited' && (
            <Button size="sm" variant="outline" disabled={busy} onClick={invite}>{t.resend}</Button>
          )}
          {status.value.state !== 'none' && isAdmin && (
            <Button size="sm" variant="ghost" disabled={busy} onClick={disconnect}>{t.disconnect}</Button>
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
