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
import { getLang } from '@/i18n/server'
import { dictionaryFor, type Dictionary } from '@/i18n/dictionaries'
import { formatDay } from '@/i18n/format'
import type { Lang } from '@/i18n/lang'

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

function columns(c: Dictionary['leads']['list']['columns']): DataColumn[] {
  return [
    { key: 'lead', label: c.lead, icon: User, className: 'w-80' },
    { key: 'score', label: c.score, icon: Gauge },
    { key: 'stage', label: c.stage, icon: Milestone },
    { key: 'streak', label: c.streak, icon: Flame },
    { key: 'active', label: c.active, icon: Activity },
    { key: 'interview', label: c.interview, icon: CalendarDays },
  ]
}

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

// last_activity_date and interview_date are plain dates, shown as stored.
function formatDate(value: string | null, lang: Lang): string {
  return value ? formatDay(value, lang) : '—'
}

export default async function LeadsPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; status?: string; page?: string; hidden?: string; peek?: string | string[] }>
}) {
  const params = await searchParams
  const lang = await getLang()
  const t = dictionaryFor(lang)
  const l = t.leads.list
  const stageLabel = (stage: string) => t.leads.stages[stage] ?? stage.replace(/_/g, ' ')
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
  const leadLabel = (lead: (typeof leads)[number]) => lead.full_name || lead.email || t.leads.unnamedLead
  const bulkRows: BulkRow[] = leads.map((lead) => ({
    id: lead.user_id,
    label: leadLabel(lead),
    csv: [
      lead.full_name ?? '',
      lead.email ?? '',
      String(lead.effective_score),
      t.leads.statuses[lead.effective_status] ?? STATUS_LABELS[lead.effective_status] ?? lead.effective_status,
      lead.journey_stage ? stageLabel(lead.journey_stage) : '',
      String(lead.current_streak ?? 0),
      csvDate(lead.last_activity_date),
      csvDate(lead.interview_date),
      lead.user_id,
    ],
  }))
  const bulk: BulkConfig = {
    page: 'leads',
    noun: l.noun,
    hide: isAdmin ? !showHidden : undefined,
    remove: isAdmin ? undefined : { mode: 'request', kind: 'lead' },
    csvColumns: l.csv,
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
    { label: l.allLeads, href: linkFor({ status: undefined, page: undefined }), active: !params.status },
    ...(Object.keys(STATUS_LABELS) as LeadStatus[]).map((value) => ({
      label: t.leads.statuses[value] ?? STATUS_LABELS[value],
      href: linkFor({ status: value, page: undefined }),
      active: params.status === value,
    })),
  ]

  const filters = isAdmin
    ? [
        {
          label: l.visibility,
          options: [
            { label: l.activeLeads, href: linkFor({ hidden: undefined, page: undefined }), active: !showHidden },
            { label: l.hiddenLeads, href: linkFor({ hidden: '1', page: undefined }), active: showHidden },
          ],
        },
      ]
    : undefined

  return (
    <>
      <PageHeader flush icon={TrendingUp} title={showHidden ? l.titleHidden : l.title} navLabel={t.shell.breadcrumb} />
      <div className="-mx-6 -mb-6">
        <ViewBar
          views={views}
          count={total}
          saved={saved}
          search={{
            name: 'q',
            placeholder: l.searchPlaceholder,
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
              title={hasFilters ? l.emptyFiltered : l.emptyNone}
              action={hasFilters ? { label: l.clearFilters, href: '/leads' } : undefined}
            />
          ) : (
            <EmptyState
              icon={TrendingUp}
              title={l.pastEnd}
              action={{ label: l.backToFirst, href: linkFor({ page: undefined }) }}
            />
          )
        ) : (
          <BulkTable key={`${normalizeQuery('leads', params)}|${page}`} rows={bulkRows} config={bulk}>
          <DataTable
            selectable
            columns={columns(l.columns)}
            footer={
              <div className="flex w-full items-center justify-between">
                <span>
                  {l.footer(total, showHidden)}
                  {totalPages > 1 && l.pageOf(page, totalPages)}
                </span>
                {totalPages > 1 && (
                  <span className="flex gap-1">
                    {page > 1 && (
                      <Button asChild variant="outline" size="xs">
                        <Link href={linkFor({ page: String(page - 1) })}>{l.previous}</Link>
                      </Button>
                    )}
                    {page < totalPages && (
                      <Button asChild variant="outline" size="xs">
                        <Link href={linkFor({ page: String(page + 1) })}>{l.next}</Link>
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
                      name={lead.full_name || t.leads.unnamed}
                      sub={lead.email ?? undefined}
                    />
                    {convertedClientIds[lead.user_id] && (
                      <Chip tone="teal">
                        <BadgeCheck className="size-3" aria-hidden />
                        {l.clientChip}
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
                <DataCell className={lang === 'en' ? 'capitalize' : undefined}>
                  {lead.journey_stage ? stageLabel(lead.journey_stage) : <MutedText>—</MutedText>}
                </DataCell>
                <DataCell className="tabular-nums">{lead.current_streak ?? 0}</DataCell>
                <DataCell className="text-fg-secondary">{formatDate(lead.last_activity_date, lang)}</DataCell>
                <DataCell className="text-fg-secondary">{formatDate(lead.interview_date, lang)}</DataCell>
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
