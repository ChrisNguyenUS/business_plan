import Link from 'next/link'
import { Eb3FieldCell, Eb3StageCell } from '@/components/inline/cells'
import { TasksPanel } from '@/components/tasks/TasksPanel'
import { RecordVisit } from '@/components/search/RecordVisit'
import { CATEGORY_LABELS, PATH_LABELS, STAGE_LABELS } from '@/lib/eb3/stages'
import { formatDate } from '@/lib/utils'
import type { Eb3Event } from '@/lib/eb3/types'
import type { Eb3PeekData } from '@/lib/peek/types'
import { PeekHeader } from './PeekHeader'
import { PeekFields, PeekSection } from './parts'

function eventText(event: Eb3Event): string {
  if (event.kind === 'stage_change') {
    const from = event.from_stage ? STAGE_LABELS[event.from_stage] : 'Start'
    const to = event.to_stage ? STAGE_LABELS[event.to_stage] : '—'
    return `${from} → ${to}`
  }
  return event.body ?? ''
}

export function Eb3Peek({ data }: { data: Eb3PeekData }) {
  return (
    <>
      <RecordVisit kind="eb3" id={data.id} label={data.name} />
      <PeekHeader
        title={data.name}
        sub={`${PATH_LABELS[data.path]} · ${CATEGORY_LABELS[data.category]}`}
        href={`/eb3/${data.id}`}
        favorite={{ kind: 'eb3', target: data.id, initial: data.starred }}
      />
      <div className="space-y-5 p-4">
        <PeekFields
          rows={[
            ['Stage', <Eb3StageCell key="stage" id={data.id} stage={data.stage} path={data.path} />],
            ['Employer', <Eb3FieldCell key="employer" id={data.id} field="employer_name" value={data.employer} />],
            ['Priority date', <Eb3FieldCell key="pd" id={data.id} field="priority_date" value={data.priorityDate} />],
            [
              'Client',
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
        <PeekSection title="Recent activity">
          {data.events.length === 0 ? (
            <p className="text-sm text-fg-tertiary">No activity yet.</p>
          ) : (
            <ul className="space-y-1.5">
              {data.events.map((event) => (
                <li key={event.id} className="text-sm">
                  <span className="mr-2 text-xs text-fg-tertiary">{formatDate(event.created_at.slice(0, 10))}</span>
                  <span className="whitespace-pre-wrap text-fg-secondary">{eventText(event)}</span>
                </li>
              ))}
            </ul>
          )}
          <Link href={`/eb3/${data.id}`} className="text-xs text-brand hover:underline">
            See all
          </Link>
        </PeekSection>
        <TasksPanel tasks={data.tasks} link={{ kind: 'eb3', id: data.id }} today={data.today} />
      </div>
    </>
  )
}
