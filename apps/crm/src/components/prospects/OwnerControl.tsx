// apps/crm/src/components/prospects/OwnerControl.tsx
'use client'

import { useState, useTransition } from 'react'
import { claimProspect, setOwner } from '@/actions/prospects'
import type { Result, TeamMember } from '@/lib/crm/types'
import { Avatar } from './Avatar'
import { memberLabel } from '@/lib/crm/team'
import { vi } from '@/i18n/vi'
import { actionErrorMessage } from '@/lib/crm/action-error'

/**
 * Admin: always a select (anyone or "Chưa ai nhận").
 * Sale: unowned → "Nhận khách" (atomic claim); owned → just the name.
 * The database enforces the same rule (crm_guard_owner).
 */
export function OwnerControl({ prospectId, ownerId, team, isAdmin, showLabel = true }: { prospectId: string; ownerId: string | null; team: TeamMember[]; isAdmin: boolean; showLabel?: boolean }) {
  const [pending, startTransition] = useTransition()
  const [error, setError] = useState('')
  const run = (action: () => Promise<Result<null>>) =>
    startTransition(async () => {
      setError('')
      try {
        const r = await action()
        if (!r.ok) setError(r.error)
      } catch (e) {
        setError(actionErrorMessage(e))
      }
    })
  const owner = team.find((m) => m.id === ownerId)

  let control: React.ReactNode
  if (isAdmin) {
    control = (
      <select
        aria-label={vi.form.owner}
        disabled={pending}
        value={ownerId ?? ''}
        onChange={(e) => run(() => setOwner(prospectId, e.target.value || null))}
        className="min-h-11 rounded-lg border border-neutral-200 bg-white px-3 text-sm"
      >
        <option value="">{vi.detail.unclaimed}</option>
        {team.map((m) => <option key={m.id} value={m.id}>{memberLabel(m)}</option>)}
      </select>
    )
  } else if (ownerId === null) {
    control = (
      <button type="button" disabled={pending} onClick={() => run(() => claimProspect(prospectId))} className="min-h-11 rounded-lg bg-brand-600 px-4 text-sm font-medium text-white hover:bg-brand-700 disabled:opacity-50">
        {vi.detail.claim}
      </button>
    )
  } else {
    control = (
      <span className="flex items-center gap-1.5 text-sm text-neutral-600">
        {showLabel && `${vi.list.owner}: `}<Avatar name={memberLabel(owner)} /> {memberLabel(owner)}
      </span>
    )
  }
  return (
    <span className="flex flex-col gap-1">
      {control}
      {error && <span className="text-xs text-red-600">{error}</span>}
    </span>
  )
}
