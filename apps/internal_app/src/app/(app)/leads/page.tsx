import { parsePeek } from '@/lib/peek/param'
import { loadPeek } from '@/lib/peek/load'
import { PeekPanel } from '@/components/peek/PeekPanel'
import Link from 'next/link'
import { BadgeCheck, CalendarDays, Flame, Gauge, Milestone, TrendingUp, User, Activity } from 'lucide-react'
import { getLeads } from '@/actions/leads'
import { getSavedViewState } from '@/actions/views'
import { normalizeQuery } from '@/lib/views/query'
import { csvDate } from '@/lib/bulk/csv'
import type { BulkConfig, BulkRow } from '@/lib/bulk/types'
import { BulkTable } from '@/components/bulk/BulkTable'
import { LEADS_PAGE_SIZE } from '@/lib/n400/leads-shape'
import LeadStatusBadge from '@/components/leads/LeadStatusBadge'
import type { LeadStatus } from '@mannaos/n400-growth'
import { isCurrentUserAdmin } from '@/lib/auth/is-admin'
import { PageHeader } from '@/components/layout/PageHeader'
import { ViewBar } from '@/components/ui/view-bar'
import { DataCell, DataRow, DataSelectCell, DataTable, type DataColumn } from '@/components/ui/data-table'
import { MutedText, NameCell } from '@/components/ui/cells'
import { Chip } from '@/components/ui/chip'
import { EmptyState } from '@/components/ui/empty-state'
import { Button } from '@/components/ui/button'

export const dynamic = 'force-dynamic'

// Record<LeadStatus, ...> ties this map to the union: adding a fifth status
// without adding it here fails to compile, instead of silently missing a
// view. '' ("All") is not part of LeadStatus, so it's added separately.
const STATUS_LABELS: Record<LeadStatus, string> = {
  sales_ready: 'Sales Ready',
  hot: 'Hot',
  warm: 'Warm',
  cold: 'Cold',
}

const COLUMNS: DataColumn[] = [
  { key: 'lead', label: 'Lead', icon: User, className: 'w-80' },
  { key: 'score', label: 'Score', icon: Gauge },
  { key: 'stage', label: 'Stage', icon: Milestone },
  { key: 'streak', label: 'Streak', icon: Flame },
  { key: 'active', label: 'Last active', icon: Activity },
  { key: 'interview', label: 'Interview', icon: CalendarDays },
]

function initialsOf(name: string | null, email: string | null): string {
  const source = name?.trim() || email?.split('@')[0] || '?'
  return source
    .split(/[\s._-]+/)
    .filter(Boolean)
    .map((part) => part[0])
    .join('')
    .toUpperCase()
    .slice(0, 2)
}

function formatDate(value: string | null): string {
  if (!value) return '—'
  return new Date(value).toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  })
}

export default async function LeadsPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; status?: string; page?: string; hidden?: string; peek?: string | string[] }>
}) {
  const params = await searchParams
  const requestedPage = Number(params.page ?? '1') || 1
  // Only admins can hide leads, so only they get the Hidden view.
  const isAdmin = await isCurrentUserAdmin()
  const showHidden = isAdmin && params.hidden === '1'
  const peek = parsePeek(params.peek)
  const [{ leads, total, page, convertedClientIds }, saved, peekData] = await Promise.all([
    getLeads({ q: params.q, status: params.status, page: requestedPage, hidden: showHidden }),
    getSavedViewState('leads', params),
    peek ? loadPeek(peek, isAdmin) : Promise.resolve(null),
  ])

  const totalPages = Math.max(1, Math.ceil(total / LEADS_PAGE_SIZE))
  const leadLabel = (lead: (typeof leads)[number]) => lead.full_name || lead.email || 'Unnamed lead'
  const bulkRows: BulkRow[] = leads.map((lead) => ({
    id: lead.user_id,
    label: leadLabel(lead),
    csv: [
      lead.full_name ?? '',
      lead.email ?? '',
      String(lead.effective_score),
      STATUS_LABELS[lead.effective_status] ?? lead.effective_status,
      lead.journey_stage ? lead.journey_stage.replace(/_/g, ' ') : '',
      String(lead.current_streak ?? 0),
      csvDate(lead.last_activity_date),
      csvDate(lead.interview_date),
      lead.user_id,
    ],
  }))
  const bulk: BulkConfig = {
    page: 'leads',
    noun: ['lead', 'leads'],
    hide: isAdmin ? !showHidden : undefined,
    remove: isAdmin ? undefined : { mode: 'request', kind: 'lead' },
    csvColumns: ['Name', 'Email', 'Score', 'Status', 'Stage', 'Streak', 'Last active', 'Interview', 'ID'],
  }
  const hasFilters = Boolean(params.q || params.status || showHidden)

  const linkFor = (overrides: Record<string, string | undefined>) => {
    const next = new URLSearchParams()
    const merged = {
      q: params.q,
      status: params.status,
      hidden: showHidden ? '1' : undefined,
      ...overrides,
    }
    for (const [key, value] of Object.entries(merged)) {
      if (value) next.set(key, value)
    }
    const qs = next.toString()
    return qs ? `/leads?${qs}` : '/leads'
  }

  const views = [
    { label: 'All leads', href: linkFor({ status: undefined, page: undefined }), active: !params.status },
    ...(Object.keys(STATUS_LABELS) as LeadStatus[]).map((value) => ({
      label: STATUS_LABELS[value],
      href: linkFor({ status: value, page: undefined }),
      active: params.status === value,
    })),
  ]

  const filters = isAdmin
    ? [
        {
          label: 'Visibility',
          options: [
            { label: 'Active leads', href: linkFor({ hidden: undefined, page: undefined }), active: !showHidden },
            { label: 'Hidden leads', href: linkFor({ hidden: '1', page: undefined }), active: showHidden },
          ],
        },
      ]
    : undefined

  return (
    <>
      <PageHeader flush icon={TrendingUp} title={showHidden ? 'Leads · Hidden' : 'Leads'} />
      <div className="-mx-6 -mb-6">
        <ViewBar
          views={views}
          count={total}
          saved={saved}
          search={{
            name: 'q',
            placeholder: 'Search name or email…',
            defaultValue: params.q,
            keep: { status: params.status, hidden: showHidden ? '1' : undefined },
            clearHref: linkFor({ q: undefined, page: undefined }),
          }}
          filters={filters}
        />
        {leads.length === 0 ? (
          total === 0 ? (
            <EmptyState
              icon={TrendingUp}
              title={hasFilters ? 'No leads match these filters' : 'No leads yet'}
              action={hasFilters ? { label: 'Clear filters', href: '/leads' } : undefined}
            />
          ) : (
            <EmptyState
              icon={TrendingUp}
              title="That page is past the end of the list."
              action={{ label: 'Back to the first page', href: linkFor({ page: undefined }) }}
            />
          )
        ) : (
          <BulkTable key={`${normalizeQuery('leads', params)}|${page}`} rows={bulkRows} config={bulk}>
          <DataTable
            selectable
            columns={COLUMNS}
            footer={
              <div className="flex w-full items-center justify-between">
                <span>
                  {total} {showHidden ? 'hidden' : 'N400Ready'} {total === 1 ? 'lead' : 'leads'}, highest score first
                  {totalPages > 1 && ` · page ${page} of ${totalPages}`}
                </span>
                {totalPages > 1 && (
                  <span className="flex gap-1">
                    {page > 1 && (
                      <Button asChild variant="outline" size="xs">
                        <Link href={linkFor({ page: String(page - 1) })}>Previous</Link>
                      </Button>
                    )}
                    {page < totalPages && (
                      <Button asChild variant="outline" size="xs">
                        <Link href={linkFor({ page: String(page + 1) })}>Next</Link>
                      </Button>
                    )}
                  </span>
                )}
              </div>
            }
          >
            {leads.map((lead) => (
              <DataRow key={lead.user_id}>
                <DataSelectCell id={lead.user_id} label={leadLabel(lead)} />
                <DataCell>
                  <span className="flex min-w-0 items-center gap-2">
                    <NameCell
                      href={`/leads/${lead.user_id}`}
                      peek={{ kind: 'lead', id: lead.user_id }}
                      initials={initialsOf(lead.full_name, lead.email)}
                      name={lead.full_name || 'Unnamed'}
                      sub={lead.email ?? undefined}
                    />
                    {convertedClientIds[lead.user_id] && (
                      <Chip tone="teal">
                        <BadgeCheck className="size-3" aria-hidden />
                        Client
                      </Chip>
                    )}
                  </span>
                </DataCell>
                <DataCell>
                  <span className="flex min-w-0 items-center gap-2">
                    <span className="font-medium tabular-nums">{lead.effective_score}</span>
                    <LeadStatusBadge status={lead.effective_status} />
                  </span>
                </DataCell>
                <DataCell className="capitalize">
                  {lead.journey_stage ? lead.journey_stage.replace(/_/g, ' ') : <MutedText>—</MutedText>}
                </DataCell>
                <DataCell className="tabular-nums">{lead.current_streak ?? 0}</DataCell>
                <DataCell className="text-fg-secondary">{formatDate(lead.last_activity_date)}</DataCell>
                <DataCell className="text-fg-secondary">{formatDate(lead.interview_date)}</DataCell>
              </DataRow>
            ))}
          </DataTable>
          </BulkTable>
        )}
      </div>
      {peek && <PeekPanel key={`${peek.kind}:${peek.id}`} data={peekData} />}
    </>
  )
}
