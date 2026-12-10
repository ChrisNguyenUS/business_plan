'use client'

import { Button } from '@/components/ui/button'
import { Chip } from '@/components/ui/chip'
import type { ChipTone } from '@/lib/ui/chip-tones'
import { useState, useTransition } from 'react'
import { emailStepUpdate, updateJobStep } from '@/actions/jobs'
import { emailKindFor } from '@/lib/jobs/email'
import {
  STEP_OWNER_LABELS,
  STEP_STATUSES,
  STEP_STATUS_LABELS,
  type StepStatus,
} from '@/lib/jobs/progress'
import type { JobStepRow } from '@/lib/jobs/types'
import { useLang, useT, useErr } from '@/i18n/client'

const STATUS_DOT: Record<StepStatus, string> = {
  todo: 'bg-line-strong',
  in_progress: 'bg-blue-500',
  waiting_client: 'bg-amber-500',
  done: 'bg-green-500',
  skipped: 'bg-muted',
}

const OWNER_TONE: Record<JobStepRow['owner'], ChipTone> = {
  manna: 'teal',
  client: 'amber',
  third_party: 'gray',
}

type Message = { kind: 'ok' | 'error'; text: string } | null

function StepRow({ step, clientEmail }: { step: JobStepRow; clientEmail: string | null }) {
  const t = useT().jobs.steps
  const tr = useErr()
  const labels = useT().jobs
  const lang = useLang()
  const [status, setStatus] = useState<StepStatus>(step.status)
  const [clientNote, setClientNote] = useState(step.client_note ?? '')
  const [internalNote, setInternalNote] = useState(step.internal_note ?? '')
  // What the database holds now; the dot and the Save button compare against it.
  const [saved, setSaved] = useState({
    status: step.status,
    clientNote: step.client_note ?? '',
    internalNote: step.internal_note ?? '',
  })
  const [message, setMessage] = useState<Message>(null)
  const [pending, startTransition] = useTransition()

  const dirty =
    status !== saved.status ||
    clientNote !== saved.clientNote ||
    internalNote !== saved.internalNote

  // Offer the email only when the step is moving to a status the client cares about.
  const canEmail =
    step.client_visible && emailKindFor(status) !== null && status !== saved.status

  function save(emailClient: boolean) {
    setMessage(null)
    startTransition(async () => {
      const result = await updateJobStep(step.id, {
        status,
        client_note: clientNote,
        internal_note: internalNote,
      })
      if (!result.ok) {
        setMessage({ kind: 'error', text: tr(result.error) })
        return
      }
      setSaved({ status, clientNote, internalNote })
      if (!emailClient) {
        setMessage({ kind: 'ok', text: t.saved })
        return
      }
      // The step is saved either way; only the email can still fail.
      const mail = await emailStepUpdate(step.id)
      setMessage(
        mail.ok
          ? { kind: 'ok', text: t.savedEmailed(mail.value.to) }
          : { kind: 'error', text: t.savedNotEmailed(tr(mail.error)) }
      )
    })
  }

  return (
    <li className="py-5 first:pt-0 last:pb-0">
      <div className="flex items-start gap-4">
        <span
          className={`mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full ${STATUS_DOT[saved.status]}`}
          aria-hidden="true"
        />
        <div className="min-w-0 flex-1 space-y-3">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="text-sm font-medium text-fg">
                {step.position}. {step.title_en}{' '}
                <Chip tone={OWNER_TONE[step.owner]} className="align-middle">
                  {labels.stepOwners[step.owner] ?? STEP_OWNER_LABELS[step.owner][lang]}
                </Chip>
              </p>
              <p className="text-xs text-fg-tertiary">{step.title_vi}</p>
              {step.description_en && (
                <p className="mt-1 text-xs text-fg-secondary">{step.description_en}</p>
              )}
              {step.description_vi && (
                <p className="text-xs text-fg-tertiary">{step.description_vi}</p>
              )}
            </div>
            <select
              aria-label={t.statusOf(step.position)}
              value={status}
              onChange={(e) => setStatus(e.target.value as StepStatus)}
              disabled={pending}
              className="h-8 rounded-md border border-line bg-background px-2.5 text-sm text-fg outline-none focus-visible:border-brand focus-visible:ring-2 focus-visible:ring-ring/30"
            >
              {STEP_STATUSES.map((s) => (
                <option key={s} value={s}>
                  {labels.stepStatuses[s] ?? STEP_STATUS_LABELS[s][lang]}
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            <label className="block">
              <span className="mb-1 block text-xs font-medium text-fg-secondary">
                {t.clientNote}
              </span>
              <textarea
                value={clientNote}
                onChange={(e) => setClientNote(e.target.value)}
                rows={2}
                disabled={pending}
                className="w-full rounded-md border border-line bg-background px-2.5 py-2 text-sm text-fg outline-none placeholder:text-fg-tertiary focus-visible:border-brand focus-visible:ring-2 focus-visible:ring-ring/30"
              />
            </label>
            <label className="block">
              <span className="mb-1 block text-xs font-medium text-fg-secondary">
                {t.internalNote}
              </span>
              <textarea
                value={internalNote}
                onChange={(e) => setInternalNote(e.target.value)}
                rows={2}
                disabled={pending}
                className="w-full rounded-md border border-line bg-background px-2.5 py-2 text-sm text-fg outline-none placeholder:text-fg-tertiary focus-visible:border-brand focus-visible:ring-2 focus-visible:ring-ring/30"
              />
            </label>
          </div>

          <div className="flex items-center gap-3">
            <Button size="sm"
              type="button"
              onClick={() => save(false)}
              disabled={!dirty || pending}
            >
              {pending ? t.saving : t.save}
            </Button>
            {canEmail && (
              <Button variant="outline" size="sm"
                type="button"
                onClick={() => save(true)}
                disabled={!clientEmail || pending}
              >
                {t.saveEmail}
              </Button>
            )}
            {canEmail && (
              <span className="text-xs text-fg-secondary">
                {clientEmail ? t.willEmail(clientEmail) : t.noEmail}
              </span>
            )}
            {message && (
              <span
                role="status"
                className={`text-xs font-semibold ${
                  message.kind === 'ok' ? 'text-green-600' : 'text-red-600'
                }`}
              >
                {message.text}
              </span>
            )}
          </div>
        </div>
      </div>
    </li>
  )
}

export default function JobStepList({
  steps,
  clientEmail,
}: {
  steps: JobStepRow[]
  clientEmail: string | null
}) {
  return (
    <ul className="divide-y divide-line-light">
      {steps.map((step) => (
        <StepRow key={step.id} step={step} clientEmail={clientEmail} />
      ))}
    </ul>
  )
}
