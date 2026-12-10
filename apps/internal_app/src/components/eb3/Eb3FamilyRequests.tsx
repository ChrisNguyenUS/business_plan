'use client'

import { useState, useTransition } from 'react'
import { Button } from '@/components/ui/button'
import { removeFamilyRequest, reopenFamilyRequest, resolveFamilyRequest } from '@/actions/eb3-family'
import type { FamilyChangeRequest } from '@/lib/eb3/family-db'
import { useLang, useT, useErr } from '@/i18n/client'
import { formatDate, toAppDate } from '@/i18n/format'

const AREA =
  'min-h-14 w-full rounded-lg border border-input bg-transparent px-2 py-1.5 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50'

export function Eb3FamilyRequests({ caseId, requests, isAdmin }: { caseId: string; requests: FamilyChangeRequest[]; isAdmin: boolean }) {
  const t = useT().eb3.familyRequests
  const tr = useErr()
  const lang = useLang()
  const [error, setError] = useState<string | null>(null)
  const [pending, startTransition] = useTransition()
  const openCount = requests.filter((r) => r.status === 'open').length

  function run(action: () => Promise<{ ok: boolean; error?: string }>) {
    setError(null)
    startTransition(async () => {
      try {
        const result = await action()
        // After an await, state updates need their own startTransition to commit with the transition (React 19).
        if (!result.ok) startTransition(() => setError(result.error ? tr(result.error) : t.saveFailed))
      } catch {
        startTransition(() => setError(t.saveFailed))
      }
    })
  }

  function resolve(event: React.FormEvent<HTMLFormElement>, request: FamilyChangeRequest) {
    event.preventDefault()
    const data = new FormData(event.currentTarget)
    run(() => resolveFamilyRequest(caseId, request.id, data))
  }

  function remove(request: FamilyChangeRequest) {
    if (!window.confirm(t.confirmDelete(request.person_label))) return
    run(() => removeFamilyRequest(caseId, request.id))
  }

  return (
    <section aria-label={t.title} className="rounded-lg border border-line bg-background">
      <div className="border-b border-line px-4 py-2.5">
        <h2 className="text-sm font-medium text-fg">
          {t.title}{openCount > 0 ? t.open(openCount) : ''}
        </h2>
      </div>
      {error && <p role="alert" className="px-4 pt-3 text-sm text-red-600">{error}</p>}
      {requests.length === 0 ? (
        <p className="px-4 py-4 text-sm text-fg-tertiary">{t.empty}</p>
      ) : (
        <ul className="divide-y divide-line-light">
          {requests.map((r) => (
            <li key={r.id} aria-label={r.person_label} className="space-y-2 px-4 py-3 text-sm">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <p className="font-medium text-fg">{r.person_label}</p>
                  <p className="text-xs text-fg-tertiary">
                    {formatDate(toAppDate(r.created_at), lang)} · {r.status === 'open' ? t.statusOpen : t.statusHandled}
                  </p>
                </div>
                {isAdmin && (
                  <Button variant="ghost" size="xs" onClick={() => remove(r)} disabled={pending} aria-label={t.deleteNamed(r.person_label)}>
                    {t.delete}
                  </Button>
                )}
              </div>
              <p className="whitespace-pre-wrap text-fg">{r.message}</p>
              {r.status === 'open' ? (
                <form onSubmit={(e) => resolve(e, r)} className="space-y-2">
                  <label htmlFor={`reply-${r.id}`} className="sr-only">{t.replyLabel(r.person_label)}</label>
                  <textarea id={`reply-${r.id}`} name="staff_reply" maxLength={1000} placeholder={t.replyPlaceholder} defaultValue={r.staff_reply ?? ''} className={AREA} />
                  <div className="flex justify-end">
                    <Button type="submit" size="sm" disabled={pending}>{t.markHandled}</Button>
                  </div>
                </form>
              ) : (
                <div className="flex items-start justify-between gap-2">
                  <p className="text-xs text-fg-secondary">{r.staff_reply ? t.reply(r.staff_reply) : t.noReply}</p>
                  <Button variant="ghost" size="xs" onClick={() => run(() => reopenFamilyRequest(caseId, r.id))} disabled={pending}>
                    {t.reopen}
                  </Button>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
