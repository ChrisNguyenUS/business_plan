import LeadStatusBadge from '@/components/leads/LeadStatusBadge'
import { RecordVisit } from '@/components/search/RecordVisit'
import { formatDate } from '@/lib/utils'
import type { LeadPeekData } from '@/lib/peek/types'
import { PeekHeader } from './PeekHeader'
import { PeekFields } from './parts'

const day = (iso: string | null) => (iso ? formatDate(iso.slice(0, 10)) : '—')

export function LeadPeek({ data }: { data: LeadPeekData }) {
  return (
    <>
      <RecordVisit kind="lead" id={data.id} label={data.name} />
      <PeekHeader
        title={data.name}
        sub={data.email}
        href={`/leads/${data.id}`}
        favorite={{ kind: 'lead', target: data.id, initial: data.starred }}
      >
        <LeadStatusBadge status={data.status} />
      </PeekHeader>
      <div className="space-y-5 p-4">
        <PeekFields
          rows={[
            ['Signed up', day(data.signedUp)],
            ['Journey', data.journeyStage ?? '—'],
            ['Score', String(data.score)],
            ['Last active', day(data.lastActive)],
            ['Hidden', data.hiddenAt ? `Since ${day(data.hiddenAt)}` : 'No'],
          ]}
        />
      </div>
    </>
  )
}
