'use client'

import Link from 'next/link'
import { Eb3FieldCell, Eb3StageCell } from '@/components/inline/cells'
import { TasksPanel } from '@/components/tasks/TasksPanel'
import { RecordVisit } from '@/components/search/RecordVisit'
import { CATEGORY_LABELS, PATH_LABELS, STAGE_LABELS } from '@/lib/eb3/stages'
import { useLang, useT } from '@/i18n/client'
import { formatDate, toAppDate } from '@/i18n/format'
import type { Dictionary } from '@/i18n/dictionaries'
import type { Eb3Event } from '@/lib/eb3/types'
import type { Eb3PeekData } from '@/lib/peek/types'
import { PeekHeader } from './PeekHeader'
import { PeekFields, PeekSection } from './parts'

function eventText(event: Eb3Event, t: Dictionary): string {
  if (event.kind === 'stage_change') {
    const stage = (key: Eb3Event['from_stage']) => (key ? (t.statuses.eb3Stage[key] ?? STAGE_LABELS[key]) : null)
    const from = stage(event.from_stage) ?? t.eb3.peek.start
    const to = stage(event.to_stage) ?? '—'
    return `${from} → ${to}`
  }
  return event.body ?? ''
}

export function Eb3Peek({ data }: { data: Eb3PeekData }) {
  const t = useT()
  const lang = useLang()
  const p = t.eb3.peek
  return (
    <>
      <RecordVisit kind="eb3" id={data.id} label={data.name} />
      <PeekHeader
        title={data.name}
        sub={`${t.statuses.eb3Path[data.path] ?? PATH_LABELS[data.path]} · ${t.statuses.eb3Category[data.category] ?? CATEGORY_LABELS[data.category]}`}
        href={`/eb3/${data.id}`}
        favorite={{ kind: 'eb3', target: data.id, initial: data.starred }}
      />
      <div className="space-y-5 p-4">
        <PeekFields
          rows={[
            [p.stage, <Eb3StageCell key="stage" id={data.id} stage={data.stage} path={data.path} />],
            [p.employer, <Eb3FieldCell key="employer" id={data.id} field="employer_name" value={data.employer} />],
            [p.priorityDate, <Eb3FieldCell key="pd" id={data.id} field="priority_date" value={data.priorityDate} />],
            [
              p.client,
              data.clientId ? (
                <Link key="client" href={`/clients/${data.clientId}`} className="hover:underline">
                  {data.name}
                </Link>
              ) : (
                '—'
              ),
            ],
          ]}
        />
        <PeekSection title={p.recent}>
          {data.events.length === 0 ? (
            <p className="text-sm text-fg-tertiary">{p.none}</p>
          ) : (
            <ul className="space-y-1.5">
              {data.events.map((event) => (
                <li key={event.id} className="text-sm">
                  <span className="mr-2 text-xs text-fg-tertiary">{formatDate(toAppDate(event.created_at), lang)}</span>
                  <span className="whitespace-pre-wrap text-fg-secondary">{eventText(event, t)}</span>
                </li>
              ))}
            </ul>
          )}
          <Link href={`/eb3/${data.id}`} className="text-xs text-brand hover:underline">
            {p.seeAll}
          </Link>
        </PeekSection>
        <TasksPanel tasks={data.tasks} link={{ kind: 'eb3', id: data.id }} today={data.today} />
      </div>
    </>
  )
}
