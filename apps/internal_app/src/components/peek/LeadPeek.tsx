'use client'

import LeadStatusBadge from '@/components/leads/LeadStatusBadge'
import { RecordVisit } from '@/components/search/RecordVisit'
import { useLang, useT } from '@/i18n/client'
import { formatDate, toAppDate } from '@/i18n/format'
import type { LeadPeekData } from '@/lib/peek/types'
import { PeekHeader } from './PeekHeader'
import { PeekFields } from './parts'

export function LeadPeek({ data }: { data: LeadPeekData }) {
  const t = useT().leads
  const lang = useLang()
  // Timestamps show the Texas date; last_activity_date is a plain date.
  const stamp = (iso: string | null) => (iso ? formatDate(toAppDate(iso), lang) : '—')
  const day = (iso: string | null) => (iso ? formatDate(iso.slice(0, 10), lang) : '—')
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
            [t.peek.signedUp, stamp(data.signedUp)],
            [t.peek.journey, data.journeyStage ? (t.stages[data.journeyStage] ?? data.journeyStage) : '—'],
            [t.peek.score, String(data.score)],
            [t.peek.lastActive, day(data.lastActive)],
            [t.peek.hidden, data.hiddenAt ? t.peek.since(stamp(data.hiddenAt)) : t.peek.no],
          ]}
        />
      </div>
    </>
  )
}
