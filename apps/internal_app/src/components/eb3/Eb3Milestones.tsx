'use client'

import { useState, useTransition } from 'react'
import { Button } from '@/components/ui/button'
import { saveEb3Milestone } from '@/actions/eb3'
import { FLAG_LABELS, MILESTONE_FLAGS, milestoneStages, milestoneState } from '@/lib/eb3/milestones'
import type { Eb3Milestone } from '@/lib/eb3/milestones'
import { STAGE_LABELS, type Eb3Path, type Eb3Stage } from '@/lib/eb3/stages'
import { formatDate } from '@/lib/utils'

const FIELD =
  'w-full rounded-lg border border-input bg-transparent px-2 py-1.5 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50'
const STATE_TEXT = { done: 'Done', current: 'Current', upcoming: 'Upcoming' } as const

function MilestoneForm({
  caseId,
  stage,
  milestone,
  onDone,
}: {
  caseId: string
  stage: Eb3Stage
  milestone: Eb3Milestone | null
  onDone: () => void
}) {
  const [error, setError] = useState<string | null>(null)
  const [pending, startTransition] = useTransition()

  function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const data = new FormData(event.currentTarget)
    setError(null)
    startTransition(async () => {
      try {
        const result = await saveEb3Milestone(caseId, data)
        if (result.ok) onDone()
        else setError(result.error)
      } catch {
        setError('Could not save. Try again.')
      }
    })
  }

  return (
    <form onSubmit={submit} className="mt-3 space-y-3 rounded-lg bg-muted/40 p-3">
      <input type="hidden" name="stage" value={stage} />
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="space-y-1">
          <label htmlFor={`flag-${stage}`} className="text-xs text-fg-secondary">Status</label>
          <select id={`flag-${stage}`} name="flag" defaultValue={milestone?.flag ?? ''} className={FIELD}>
            <option value="">Normal (from the stage)</option>
            {MILESTONE_FLAGS.map((flag) => (
              <option key={flag} value={flag}>{FLAG_LABELS[flag]}</option>
            ))}
          </select>
        </div>
        <div className="space-y-1">
          <label htmlFor={`done-${stage}`} className="text-xs text-fg-secondary">Completed on (optional)</label>
          <input id={`done-${stage}`} name="completed_on" type="date" defaultValue={milestone?.completed_on ?? ''} className={FIELD} />
        </div>
      </div>
      <div className="space-y-1">
        <label htmlFor={`client-${stage}`} className="text-xs text-fg-secondary">Note for the client</label>
        <textarea id={`client-${stage}`} name="client_note" rows={3} defaultValue={milestone?.client_note ?? ''} className={FIELD} />
      </div>
      <div className="space-y-1">
        <label htmlFor={`internal-${stage}`} className="text-xs text-fg-secondary">Internal note (never shown to the client)</label>
        <textarea id={`internal-${stage}`} name="internal_note" rows={3} defaultValue={milestone?.internal_note ?? ''} className={FIELD} />
      </div>
      {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
      <div className="flex justify-end gap-2">
        <Button type="button" variant="ghost" size="sm" onClick={onDone} disabled={pending}>Cancel</Button>
        <Button type="submit" size="sm" disabled={pending}>{pending ? 'Saving…' : 'Save'}</Button>
      </div>
    </form>
  )
}

/** One row per milestone of the case's path; the stage menu stays the only way to move the case. */
export function Eb3Milestones({
  caseId,
  path,
  stage,
  milestones,
}: {
  caseId: string
  path: Eb3Path
  stage: Eb3Stage
  milestones: Eb3Milestone[]
}) {
  const [open, setOpen] = useState<Eb3Stage | null>(null)
  const byStage = new Map(milestones.map((m) => [m.stage, m]))
  return (
    <section aria-label="Milestones" className="rounded-lg border border-line bg-background">
      <div className="border-b border-line px-4 py-2.5">
        <h2 className="text-sm font-medium text-fg">Milestones</h2>
        <p className="text-xs text-fg-tertiary">
          The client sees the status, date and client note. Internal notes stay here.
        </p>
      </div>
      <ol className="divide-y divide-line-light">
        {milestoneStages(path).map((key) => {
          const m = byStage.get(key) ?? null
          const meta = [
            STATE_TEXT[milestoneState(path, stage, key)],
            m?.flag ? FLAG_LABELS[m.flag] : null,
            m?.completed_on ? `Completed ${formatDate(m.completed_on)}` : null,
            m?.client_note ? 'Client note' : null,
            m?.internal_note ? 'Internal note' : null,
          ]
            .filter(Boolean)
            .join(' · ')
          return (
            <li key={key} className="px-4 py-2.5 text-sm">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <p className="text-fg">{STAGE_LABELS[key]}</p>
                  <p className="text-xs text-fg-tertiary">{meta}</p>
                </div>
                <Button
                  variant="ghost"
                  size="sm"
                  aria-label={`Edit ${STAGE_LABELS[key]}`}
                  aria-expanded={open === key}
                  onClick={() => setOpen(open === key ? null : key)}
                >
                  {open === key ? 'Close' : 'Edit'}
                </Button>
              </div>
              {open === key && <MilestoneForm caseId={caseId} stage={key} milestone={m} onDone={() => setOpen(null)} />}
            </li>
          )
        })}
      </ol>
    </section>
  )
}
