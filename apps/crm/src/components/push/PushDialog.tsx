'use client'

import { useState } from 'react'
import { sendTestPush } from '@/actions/push'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent } from '@/components/ui/dialog'
import { toast } from '@/components/ui/toaster'
import { actionErrorMessage } from '@/lib/crm/action-error'
import { disablePush, enablePush } from '@/lib/push/client'
import type { PushState } from '@/lib/push/state'
import { vi } from '@/i18n/vi'

type Props = { open: boolean; onOpenChange: (open: boolean) => void; state: PushState | null; publicKey: string; refresh: () => Promise<void>; onEnabled: () => void }

export function PushDialog({ open, onOpenChange, state, publicKey, refresh, onEnabled }: Props) {
  const [busy, setBusy] = useState(false)

  async function run(work: () => Promise<string>) {
    setBusy(true)
    try {
      toast('success', await work())
    } catch (err) {
      toast('error', err instanceof Refused ? err.message : actionErrorMessage(err, vi.push.failed))
    } finally {
      await refresh()
      setBusy(false)
    }
  }
  const enable = () => run(async () => {
    const r = await enablePush(publicKey)
    if (!r.ok) throw new Refused(r.error)
    onEnabled()
    return vi.push.enabled
  })
  const test = () => run(async () => {
    const r = await sendTestPush()
    if (!r.ok) throw new Refused(r.error)
    return vi.push.testQueued
  })
  const disable = () => run(async () => {
    await disablePush()
    return vi.push.disabled
  })

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent title={vi.push.title}>
        <div className="flex flex-col gap-4 text-neutral-700">
          {state === null && <p>{vi.push.checking}</p>}
          {state === 'install' && (
            <>
              <p>{vi.push.installIntro}</p>
              <ol className="list-decimal space-y-1 pl-5">
                {vi.push.installSteps.map((s) => <li key={s}>{s}</li>)}
              </ol>
            </>
          )}
          {state === 'unsupported' && <p>{vi.push.unsupported}</p>}
          {state === 'blocked' && <p>{vi.push.blocked}</p>}
          {(state === 'install' || state === 'unsupported' || state === 'blocked') && (
            <Button type="button" variant="outline" className="min-h-11" onClick={() => onOpenChange(false)}>{vi.inline.close}</Button>
          )}
          {state === 'off' && (
            <>
              <p>{vi.push.offText}</p>
              <Button type="button" className="min-h-11" disabled={busy} onClick={enable}>{busy ? vi.push.working : vi.push.enable}</Button>
            </>
          )}
          {state === 'on' && (
            <>
              <p>{vi.push.onText}</p>
              <div className="flex gap-2">
                <Button type="button" className="min-h-11 flex-1" disabled={busy} onClick={test}>{vi.push.test}</Button>
                <Button type="button" variant="outline" className="min-h-11 flex-1" disabled={busy} onClick={disable}>{vi.push.disable}</Button>
              </div>
            </>
          )}
        </div>
      </DialogContent>
    </Dialog>
  )
}

/** An answer meant for the user, not a crash. */
class Refused extends Error {}
