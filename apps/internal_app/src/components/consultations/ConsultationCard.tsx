'use client'

import { BadgeCheck, UserPlus } from 'lucide-react'
import Link from 'next/link'
import { Button } from '@/components/ui/button'
import { useRouter } from 'next/navigation'
import { useEffect, useState } from 'react'
import { useLang, useT, useErr } from '@/i18n/client'
import { formatStamp } from '@/i18n/format'
import { updateConsultation } from '@/actions/consultations'
import {
  CONSULTATION_OUTCOMES,
  CONSULTATION_STATUSES,
  OUTCOME_LABELS,
  STATUS_LABELS,
  daysSince,
  topicLabel,
  type ConsultationOutcome,
  type ConsultationRow,
  type ConsultationStatus,
} from '@/lib/n400/consultation'

const fieldClass =
  'w-full rounded-md border border-line bg-background px-2.5 py-1.5 text-sm text-fg outline-none placeholder:text-fg-tertiary focus-visible:border-brand focus-visible:ring-2 focus-visible:ring-ring/30 disabled:opacity-50'

export default function ConsultationCard({
  row,
  clientId,
  showAge,
}: {
  row: ConsultationRow
  /** Set when this lead has already been converted. */
  clientId: string | null
  /** Follow-up tab: show how long the request has gone untouched. */
  showAge: boolean
}) {
  const router = useRouter()
  const dict = useT()
  const tr = useErr()
  const t = dict.consultations
  const c = t.card
  const lang = useLang()
  const [status, setStatus] = useState(row.status)
  const [outcome, setOutcome] = useState(row.outcome ?? '')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [saved, setSaved] = useState(false)
  // Re-sync local state when the server row changes (adjust-state-during-render pattern).
  const [seenUpdatedAt, setSeenUpdatedAt] = useState(row.updated_at)
  if (seenUpdatedAt !== row.updated_at) {
    setSeenUpdatedAt(row.updated_at)
    setStatus(row.status)
    setOutcome(row.outcome ?? '')
  }

  useEffect(() => {
    if (!saved) return
    const t = setTimeout(() => setSaved(false), 2000)
    return () => clearTimeout(t)
  }, [saved])

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    setSaving(true)
    setError('')
    setSaved(false)
    const result = await updateConsultation(row.id, new FormData(e.currentTarget))
    setSaving(false)
    if (!result.ok) {
      setError(tr(result.error))
      return
    }
    setSaved(true)
    router.refresh()
  }

  const isDone = status === 'done'
  const needsOutcome = row.status === 'done' && !row.outcome

  return (
    <form
      onSubmit={handleSubmit}
      onChange={() => setSaved(false)}
      className="bg-background rounded-lg p-5 space-y-4 border border-line"
    >
      <input type="hidden" name="expected_updated_at" value={row.updated_at} />
      <div className="flex items-start justify-between gap-4">
        <div className="min-w-0">
          <Link
            href={`/leads/${row.user_id}`}
            className="text-sm font-medium text-fg hover:underline"
          >
            {row.name || dict.leads.unnamed}
          </Link>
          <p className="text-xs text-fg-secondary mt-0.5">
            {row.phone ? (
              <a href={`tel:${row.phone}`} className="text-primary font-medium hover:underline">
                {row.phone}
              </a>
            ) : (
              c.noPhone
            )}
            {' · '}
            {row.topic ? (t.topics[row.topic] ?? topicLabel(row.topic)) : topicLabel(row.topic)}
            {row.preferred_time ? c.prefers(row.preferred_time) : ''}
          </p>
          <p className="text-[11px] text-fg-tertiary mt-0.5">
            {c.requested(formatStamp(row.created_at, lang))}
            {showAge && ` · ${c.updatedAgo(daysSince(row.updated_at))}`}
            {needsOutcome && (
              <span className="ml-1 font-semibold text-amber-700">{c.needsOutcome}</span>
            )}
          </p>
        </div>
        {row.outcome === 'won' &&
          (clientId ? (
            <Button asChild variant="outline" size="sm" className="shrink-0">
              <Link href={`/clients/${clientId}`}>
                <BadgeCheck aria-hidden />
                {dict.leads.viewClient}
              </Link>
            </Button>
          ) : (
            <Button asChild size="sm" className="shrink-0">
              <Link href={`/clients/new?fromLead=${row.user_id}`}>
                <UserPlus aria-hidden />
                {dict.leads.convertToClient}
              </Link>
            </Button>
          ))}
      </div>

      <div className="grid grid-cols-2 gap-3">
        <label className="text-xs text-fg-tertiary">
          {c.status}
          <select
            name="status"
            value={status}
            onChange={(e) => {
              setStatus(e.target.value)
              if (e.target.value !== 'done') setOutcome('')
            }}
            className={`${fieldClass} mt-1 normal-case tracking-normal`}
          >
            {CONSULTATION_STATUSES.map((s: ConsultationStatus) => (
              <option key={s} value={s}>
                {t.statuses[s] ?? STATUS_LABELS[s]}
              </option>
            ))}
          </select>
        </label>
        <label className="text-xs text-fg-tertiary">
          {c.outcome} {!isDone && <span className="normal-case">{c.afterDone}</span>}
          <select
            name="outcome"
            value={outcome}
            disabled={!isDone}
            onChange={(e) => setOutcome(e.target.value)}
            className={`${fieldClass} mt-1 normal-case tracking-normal`}
          >
            <option value="">—</option>
            {CONSULTATION_OUTCOMES.map((o: ConsultationOutcome) => (
              <option key={o} value={o}>
                {t.outcomes[o] ?? OUTCOME_LABELS[o]}
              </option>
            ))}
          </select>
        </label>
      </div>

      <textarea
        key={`note:${row.updated_at}`}
        name="note"
        defaultValue={row.note ?? ''}
        rows={2}
        placeholder={c.notePlaceholder}
        className={fieldClass}
      />
      {isDone && outcome && (
        <textarea
          key={`outcome_note:${row.updated_at}`}
          name="outcome_note"
          defaultValue={row.outcome_note ?? ''}
          rows={2}
          placeholder={c.outcomeNote}
          className={fieldClass}
        />
      )}

      <div className="flex items-center justify-end gap-3">
        {saved && (
          <p role="status" className="text-xs text-emerald-700 font-medium">
            {c.saved}
          </p>
        )}
        {error && <p className="text-xs text-red-600 font-medium">{error}</p>}
        <Button type="submit" size="sm" disabled={saving}>
          {saving ? c.saving : c.save}
        </Button>
      </div>
    </form>
  )
}
