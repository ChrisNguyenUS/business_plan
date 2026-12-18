'use client'

import { useState, useTransition } from 'react'
import { unstable_rethrow } from 'next/navigation'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent } from '@/components/ui/dialog'
import { setTeamAccountLocked, setTeamAccountPassword } from '@/actions/team'
import { useErr, useT } from '@/i18n/client'
import { MIN_PASSWORD_LENGTH } from '@/lib/team/accounts'

const FIELD =
  'w-full rounded-lg border border-input bg-transparent px-2 py-1.5 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50'

type Open = 'password' | 'lock' | null

/** "New password" and "Lock / Unlock" for one staff or sales row of the Team page. */
export function TeamRowActions({ id, name, locked }: { id: string; name: string; locked: boolean | null }) {
  const t = useT()
  const [open, setOpen] = useState<Open>(null)
  const [done, setDone] = useState<string | null>(null)
  const close = () => setOpen(null)

  return (
    <div className="flex items-center justify-end gap-1">
      {done && (
        <span role="status" className="mr-2 text-xs text-fg-secondary">
          {done}
        </span>
      )}
      <Button size="sm" variant="ghost" onClick={() => { setDone(null); setOpen('password') }}>
        {t.team.newPassword}
      </Button>
      {locked !== null && (
        <Button size="sm" variant="ghost" onClick={() => { setDone(null); setOpen('lock') }}>
          {locked ? t.team.unlock : t.team.lock}
        </Button>
      )}
      <Dialog open={open === 'password'} onOpenChange={(o) => !o && close()}>
        <DialogContent title={t.team.newPasswordFor(name)}>
          <PasswordForm id={id} onCancel={close} onDone={() => { close(); setDone(t.team.passwordChanged) }} />
        </DialogContent>
      </Dialog>
      <Dialog open={open === 'lock'} onOpenChange={(o) => !o && close()}>
        <DialogContent title={locked ? t.team.unlockTitle(name) : t.team.lockTitle(name)}>
          <LockConfirm id={id} locked={!!locked} onCancel={close} onDone={() => { close(); setDone(locked ? t.team.unlocked : t.team.locked) }} />
        </DialogContent>
      </Dialog>
    </div>
  )
}

/** Runs one action, shows its error, and keeps the button busy meanwhile. */
function useAction() {
  const t = useT()
  const err = useErr()
  const [error, setError] = useState<string | null>(null)
  const [pending, startTransition] = useTransition()
  function run(action: () => Promise<{ ok: true } | { ok: false; error: string }>, onDone: () => void) {
    setError(null)
    startTransition(async () => {
      try {
        const result = await action()
        if (result.ok) onDone()
        else setError(err(result.error))
      } catch (e) {
        unstable_rethrow(e)
        setError(t.common.saveFailed)
      }
    })
  }
  return { error, pending, run }
}

function ErrorLine({ error }: { error: string | null }) {
  return error ? (
    <p role="alert" className="text-xs text-red-600">
      {error}
    </p>
  ) : null
}

function PasswordForm({ id, onCancel, onDone }: { id: string; onCancel: () => void; onDone: () => void }) {
  const t = useT()
  const { error, pending, run } = useAction()
  const [show, setShow] = useState(false)

  function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (pending) return
    const data = new FormData(event.currentTarget)
    run(() => setTeamAccountPassword(id, data), onDone)
  }

  return (
    <form onSubmit={submit} className="space-y-3" autoComplete="off">
      <div className="space-y-1">
        <label htmlFor={`pw-${id}`} className="text-xs text-fg-secondary">
          {t.team.password}
        </label>
        <div className="flex gap-2">
          <input
            id={`pw-${id}`}
            name="password"
            type={show ? 'text' : 'password'}
            required
            minLength={MIN_PASSWORD_LENGTH}
            maxLength={72}
            autoComplete="new-password"
            autoFocus
            className={FIELD}
          />
          <Button type="button" variant="ghost" size="sm" onClick={() => setShow((v) => !v)} aria-pressed={show}>
            {show ? t.team.hide : t.team.show}
          </Button>
        </div>
        <p className="text-xs text-fg-tertiary">{t.team.newPasswordHint(MIN_PASSWORD_LENGTH)}</p>
      </div>
      <ErrorLine error={error} />
      <div className="flex justify-end gap-2">
        <Button type="button" variant="ghost" size="sm" onClick={onCancel}>
          {t.common.cancel}
        </Button>
        <Button type="submit" size="sm" disabled={pending}>
          {pending ? t.common.saving : t.common.save}
        </Button>
      </div>
    </form>
  )
}

function LockConfirm({ id, locked, onCancel, onDone }: { id: string; locked: boolean; onCancel: () => void; onDone: () => void }) {
  const t = useT()
  const { error, pending, run } = useAction()
  return (
    <div className="space-y-3">
      <p className="text-sm text-fg-secondary">{locked ? t.team.unlockBody : t.team.lockBody}</p>
      <ErrorLine error={error} />
      <div className="flex justify-end gap-2">
        <Button type="button" variant="ghost" size="sm" onClick={onCancel}>
          {t.common.cancel}
        </Button>
        <Button
          type="button"
          size="sm"
          variant={locked ? 'default' : 'destructive'}
          disabled={pending}
          onClick={() => run(() => setTeamAccountLocked(id, !locked), onDone)}
        >
          {locked ? t.team.unlock : t.team.lock}
        </Button>
      </div>
    </div>
  )
}
