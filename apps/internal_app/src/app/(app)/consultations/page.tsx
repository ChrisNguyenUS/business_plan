import Link from 'next/link'
import { getConsultations } from '@/actions/consultations'
import ConsultationCard from '@/components/consultations/ConsultationCard'
import { Headset } from 'lucide-react'
import { PageHeader } from '@/components/layout/PageHeader'
import { EmptyState } from '@/components/ui/empty-state'
import { isUuid } from '@/lib/n400/lead-prefill'
import {
  INBOX_TABS,
  firstTabWithRows,
  inboxTab,
  sortForTab,
  type InboxTab,
} from '@/lib/n400/consultation'

export const dynamic = 'force-dynamic'

const TAB_LABELS: Record<InboxTab, string> = {
  open: 'Open',
  follow_up: 'Follow-up',
  closed: 'Closed',
}

export default async function ConsultationsPage({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string; lead?: string }>
}) {
  const params = await searchParams
  const lead = isUuid(params.lead) ? params.lead : null

  const { rows: allRows, closedCapped, convertedClientIds } = await getConsultations(lead ?? undefined)
  const rows = allRows
  const byTab: Record<InboxTab, typeof rows> = { open: [], follow_up: [], closed: [] }
  for (const row of rows) byTab[inboxTab(row)].push(row)
  const tab: InboxTab = INBOX_TABS.includes(params.tab as InboxTab)
    ? (params.tab as InboxTab)
    : lead
      ? firstTabWithRows({
          open: byTab.open.length,
          follow_up: byTab.follow_up.length,
          closed: byTab.closed.length,
        })
      : 'open'
  const waiting = rows.filter((r) => r.status === 'new').length
  const visible = sortForTab(byTab[tab], tab)
  const leadQuery = lead ? `lead=${lead}` : ''
  const tabHref = (t: InboxTab) => {
    const q = [t === 'open' && !lead ? '' : `tab=${t}`, leadQuery].filter(Boolean).join('&')
    return q ? `/consultations?${q}` : '/consultations'
  }

  return (
    <>
      <PageHeader
        icon={Headset}
        title="Consultations"
        actions={
          <span className="text-xs text-fg-tertiary">
            {waiting === 0
              ? lead
                ? 'Nothing waiting from this lead'
                : 'Nobody waiting for a call'
              : lead
                ? `${waiting} waiting for a call from this lead`
                : `${waiting} waiting for a call`}
            {closedCapped && tab === 'closed' && ' · Closed shows the 500 most recently updated'}
          </span>
        }
      />
      <div className="max-w-4xl space-y-4">
      {lead && (
        <p className="text-sm text-fg-secondary">
          Showing requests from this lead ·{' '}
          <Link
            href={tab === 'open' ? '/consultations' : `/consultations?tab=${tab}`}
            className="font-medium text-primary hover:underline"
          >
            Show all
          </Link>
        </p>
      )}

      <nav className="-mx-6 flex gap-4 border-b border-line px-6" aria-label="Inbox tabs">
        {INBOX_TABS.map((t) => (
          <Link
            key={t}
            href={tabHref(t)}
            aria-current={t === tab ? 'page' : undefined}
            className={`-mb-px border-b-2 py-2 text-sm transition-colors ${
              t === tab ? 'border-fg font-medium text-fg' : 'border-transparent text-fg-tertiary hover:text-fg-secondary'
            }`}
          >
            {TAB_LABELS[t]} <span className="text-fg-tertiary">{byTab[t].length}</span>
          </Link>
        ))}
      </nav>

      {visible.length === 0 ? (
        <EmptyState icon={Headset} title={`No ${TAB_LABELS[tab].toLowerCase()} requests`} />
      ) : (
        <div className="space-y-3">
          {visible.map((row) => (
            <ConsultationCard
              key={row.id}
              row={row}
              clientId={convertedClientIds[row.user_id] ?? null}
              showAge={tab === 'follow_up'}
            />
          ))}
        </div>
      )}
      </div>
    </>
  )
}
