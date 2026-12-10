'use client'

import { PeekLink } from '@/components/peek/PeekLink'
import { useState, useTransition } from 'react'
import { cn } from 'cn'
import { changeEb3Stage } from '@/actions/eb3'
import { useT, useErr } from '@/i18n/client'
import { Eb3StageChip } from '@/components/eb3/Eb3StageChip'
import { PdBadge } from '@/components/eb3/PdBadge'
import { STAGE_LABELS, isStageAllowed, type Eb3Path, type Eb3Stage } from '@/lib/eb3/stages'
import type { PdResult } from '@/lib/eb3/priority-date'

export interface KanbanCard {
  id: string
  name: string
  employer: string | null
  stage: Eb3Stage
  path: Eb3Path
  pd: PdResult
  daysInStage: number
}

/** Own MIME type: a dragged link or text carries none, so it is ignored on drop. */
export const EB3_DRAG_TYPE = 'application/x-eb3-case'

/**
 * Columns are stages; dragging a card saves its new stage. Native HTML5 drag
 * events (no library). Touch screens do not fire them, so on a phone a card
 * is just a link to the record page, where the stage is changed (spec §3.2).
 */
export function Eb3Kanban({ cards, columns }: { cards: KanbanCard[]; columns: Eb3Stage[] }) {
  // A drag shows its stage only while the server still reports the stage the
  // card had when it was dragged; once fresh data arrives, the server wins.
  const dict = useT()
  const tr = useErr()
  const t = dict.eb3.kanban
  const [moved, setMoved] = useState<Record<string, { stage: Eb3Stage; from: Eb3Stage }>>({})
  const [over, setOver] = useState<Eb3Stage | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [, startTransition] = useTransition()

  const stageOf = (card: KanbanCard) => {
    const entry = moved[card.id]
    return entry && entry.from === card.stage ? entry.stage : card.stage
  }

  function drop(stage: Eb3Stage, cardId: string) {
    setOver(null)
    const card = cards.find((c) => c.id === cardId)
    if (!card) return
    const shown = stageOf(card)
    if (shown === stage || !isStageAllowed(card.path, stage)) return
    setError(null)
    setMoved((m) => ({ ...m, [card.id]: { stage, from: card.stage } }))
    startTransition(async () => {
      let message: string | null = null
      try {
        const result = await changeEb3Stage(card.id, stage)
        if (!result.ok) message = tr(result.error)
      } catch {
        message = t.tryAgain
      }
      if (message) {
        // Undo only this drag: a later drag of the same card keeps its own entry.
        setMoved((m) => {
          if (m[card.id]?.stage !== stage) return m
          const rest = { ...m }
          delete rest[card.id]
          return rest
        })
        setError(t.moveFailed(card.name, message))
      }
    })
  }

  return (
    <div className="flex flex-col">
      {error && (
        <p role="alert" className="border-b border-line bg-danger-soft px-3 py-2 text-sm text-red-700">
          {error}
        </p>
      )}
      <div className="flex gap-2 overflow-x-auto p-3">
        {columns.map((stage) => {
          const inColumn = cards.filter((card) => stageOf(card) === stage)
          return (
            <section
              key={stage}
              aria-label={dict.statuses.eb3Stage[stage] ?? STAGE_LABELS[stage]}
              onDragOver={(event) => {
                event.preventDefault()
                setOver(stage)
              }}
              onDragLeave={() => setOver((current) => (current === stage ? null : current))}
              onDrop={(event) => {
                event.preventDefault()
                drop(stage, event.dataTransfer.getData(EB3_DRAG_TYPE))
              }}
              className={cn(
                'flex w-64 shrink-0 flex-col rounded-lg bg-surface-secondary',
                over === stage && 'ring-2 ring-primary/40'
              )}
            >
              <h2 className="flex items-center justify-between px-2 py-1.5">
                <Eb3StageChip stage={stage} />
                <span className="text-xs text-fg-tertiary tabular-nums">{inColumn.length}</span>
              </h2>
              <ul className="flex min-h-12 flex-col gap-1.5 px-1.5 pb-1.5">
                {inColumn.map((card) => (
                  <li
                    key={card.id}
                    draggable
                    onDragStart={(event) => {
                      event.dataTransfer.setData(EB3_DRAG_TYPE, card.id)
                      event.dataTransfer.effectAllowed = 'move'
                    }}
                    className="cursor-grab rounded-md border border-line bg-background p-2 shadow-xs active:cursor-grabbing"
                  >
                    <PeekLink
                      href={`/eb3/${card.id}`}
                      peek={{ kind: 'eb3', id: card.id }}
                      draggable={false}
                      className="block truncate text-sm font-medium text-fg hover:underline"
                    >
                      {card.name}
                    </PeekLink>
                    <p className="truncate text-xs text-fg-tertiary">{card.employer ?? t.noEmployer}</p>
                    <div className="mt-1.5 flex items-center justify-between">
                      <PdBadge result={card.pd} />
                      <span className="text-xs text-fg-tertiary tabular-nums" title={t.daysInStage}>
                        {card.daysInStage}d
                      </span>
                    </div>
                  </li>
                ))}
              </ul>
            </section>
          )
        })}
      </div>
    </div>
  )
}
