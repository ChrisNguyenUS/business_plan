'use client'

import { useState, useTransition } from 'react'
import { unstable_rethrow } from 'next/navigation'
import { UserPlus } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent } from '@/components/ui/dialog'
import { createTeamAccount } from '@/actions/team'
import { useErr, useT } from '@/i18n/client'
import { MIN_PASSWORD_LENGTH, TEAM_ROLES, type TeamRole } from '@/lib/team/accounts'

const FIELD =
  'w-full rounded-lg border border-input bg-transparent px-2 py-1.5 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50'

/** Admin-only "Create account" button and its dialog (name, email, password, role). */
export function CreateAccountButton() {
  const t = useT()
  const [open, setOpen] = useState(false)
  const [done, setDone] = useState<string | null>(null)

  return (
    <div className="flex items-center gap-3">
      {done && (
        <p role="status" className="text-xs text-fg-secondary">
          {t.team.created(done)}
        </p>
      )}
      <Button size="sm" onClick={() => { setDone(null); setOpen(true) }}>
        <UserPlus aria-hidden />
        {t.team.create}
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent title={t.team.create}>
          {/* Mounted only while open, so every opening starts empty. */}
          <AccountForm
            onCancel={() => setOpen(false)}
            onCreated={(email) => {
              setOpen(false)
              setDone(email)
            }}
          />
        </DialogContent>
      </Dialog>
    </div>
  )
}

function AccountForm({ onCancel, onCreated }: { onCancel: () => void; onCreated: (email: string) => void }) {
  const t = useT()
  const err = useErr()
  const [role, setRole] = useState<TeamRole>('staff')
  const [showPassword, setShowPassword] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [pending, startTransition] = useTransition()

  function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (pending) return
    const data = new FormData(event.currentTarget)
    setError(null)
    startTransition(async () => {
      try {
        const result = await createTeamAccount(data)
        if (result.ok) onCreated(String(data.get('email') ?? '').trim().toLowerCase())
        else setError(err(result.error))
      } catch (e) {
        unstable_rethrow(e)
        setError(t.common.saveFailed)
      }
    })
  }

  return (
    <form onSubmit={submit} className="space-y-3" autoComplete="off">
      <label className="block space-y-1">
        <span className="text-xs text-fg-secondary">{t.team.fullName}</span>
        <input name="fullName" required maxLength={120} autoFocus className={FIELD} />
      </label>
      <label className="block space-y-1">
        <span className="text-xs text-fg-secondary">{t.team.email}</span>
        <input name="email" type="email" required autoComplete="off" className={FIELD} />
      </label>
      <div className="space-y-1">
        <label htmlFor="team-password" className="text-xs text-fg-secondary">
          {t.team.password}
        </label>
        <div className="flex gap-2">
          <input
            id="team-password"
            name="password"
            type={showPassword ? 'text' : 'password'}
            required
            minLength={MIN_PASSWORD_LENGTH}
            maxLength={72}
            autoComplete="new-password"
            className={FIELD}
          />
          <Button type="button" variant="ghost" size="sm" onClick={() => setShowPassword((v) => !v)} aria-pressed={showPassword}>
            {showPassword ? t.team.hide : t.team.show}
          </Button>
        </div>
        <p className="text-xs text-fg-tertiary">{t.team.passwordHint(MIN_PASSWORD_LENGTH)}</p>
      </div>
      <fieldset className="space-y-1">
        <legend className="text-xs text-fg-secondary">{t.team.role}</legend>
        <div className="grid grid-cols-2 gap-2">
          {TEAM_ROLES.map((r) => (
            <label
              key={r}
              className="flex cursor-pointer flex-col gap-0.5 rounded-lg border border-line px-3 py-2 text-sm has-[:checked]:border-primary has-[:checked]:bg-primary/5"
            >
              <span className="flex items-center gap-2">
                <input type="radio" name="role" value={r} checked={role === r} onChange={() => setRole(r)} />
                {t.team.roles[r]}
              </span>
              <span className="text-xs text-fg-tertiary">{t.team.roleHints[r]}</span>
            </label>
          ))}
        </div>
      </fieldset>
      {error && (
        <p role="alert" className="text-xs text-red-600">
          {error}
        </p>
      )}
      <div className="flex justify-end gap-2">
        <Button type="button" variant="ghost" size="sm" onClick={onCancel}>
          {t.common.cancel}
        </Button>
        <Button type="submit" size="sm" disabled={pending}>
          {pending ? t.team.creating : t.team.create}
        </Button>
      </div>
    </form>
  )
}
