import { parsePeek } from '@/lib/peek/param'
import { loadPeek } from '@/lib/peek/load'
import { PeekPanel } from '@/components/peek/PeekPanel'
import Link from 'next/link'
import { Banknote, Building2, CalendarClock, Clock, Flag, Plane, Plus, Route, User } from 'lucide-react'
import { getEb3Cases, getLatestBulletin } from '@/actions/eb3'
import { getSavedViewState } from '@/actions/views'
import { isCurrentUserAdmin } from '@/lib/auth/is-admin'
import { normalizeQuery } from '@/lib/views/query'
import { csvDate } from '@/lib/bulk/csv'
import type { BulkConfig, BulkRow } from '@/lib/bulk/types'
import { BulkTable } from '@/components/bulk/BulkTable'
import { PageHeader } from '@/components/layout/PageHeader'
import { ViewBar } from '@/components/ui/view-bar'
import { DataCell, DataRow, DataSelectCell, DataTable, type DataColumn } from '@/components/ui/data-table'
import { DateCell, MutedText, NameCell } from '@/components/ui/cells'
import { EmptyState } from '@/components/ui/empty-state'
import { Button } from '@/components/ui/button'
import { Eb3FieldCell, Eb3StageCell } from '@/components/inline/cells'
import { PdBadge } from '@/components/eb3/PdBadge'
import { Eb3Kanban } from '@/components/eb3/Eb3Kanban'
import { balanceDue } from '@/lib/eb3/balance'
import { branchPath, clientName, daysInStage, filterCases, kanbanCases, listHref, parseListParams } from '@/lib/eb3/list'
import { checkPriorityDate, type BulletinSnapshot } from '@/lib/eb3/priority-date'
import { EB3_STAGES, PATH_SHORT, STAGE_LABELS, kanbanStages } from '@/lib/eb3/stages'
import type { Eb3ListRow } from '@/lib/eb3/types'
import { formatCurrency, getInitials } from '@/lib/utils'
import { getT } from '@/i18n/server'
import type { Dictionary } from '@/i18n/dictionaries'

export const dynamic = 'force-dynamic'

function columns(c: Dictionary['eb3']['list']['columns']): DataColumn[] {
  return [
    { key: 'client', label: c.client, icon: User, className: 'w-64' },
    { key: 'stage', label: c.stage, icon: Flag },
    { key: 'path', label: c.path, icon: Route, className: 'w-16' },
    { key: 'employer', label: c.employer, icon: Building2 },
    { key: 'pd', label: c.pd, icon: CalendarClock },
    { key: 'turn', label: c.bulletin, icon: Plane },
    { key: 'due', label: c.balance, icon: Banknote },
    { key: 'updated', label: c.updated, icon: Clock },
  ]
}

const pdOf = (row: Eb3ListRow, bulletin: BulletinSnapshot | null) =>
  checkPriorityDate({ priorityDate: row.priority_date, path: row.path, category: row.visa_category, bulletin })

export default async function Eb3Page({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>
}) {
  const raw = await searchParams
  const t = await getT()
  const l = t.eb3.list
  const stageName = (stage: keyof typeof STAGE_LABELS) => t.statuses.eb3Stage[stage] ?? STAGE_LABELS[stage]
  const params = parseListParams(raw)
  const peek = parsePeek(raw.peek)
  const adminCheck = isCurrentUserAdmin()
  const [cases, bulletin, saved, isAdmin, peekData] = await Promise.all([
    getEb3Cases(),
    getLatestBulletin(),
    getSavedViewState('eb3', raw),
    adminCheck,
    peek ? adminCheck.then((admin) => loadPeek(peek, admin)) : Promise.resolve(null),
  ])
  const isKanban = params.view === 'kanban'
  const shown = filterCases(cases, { q: params.q, stage: isKanban ? null : params.stage })
  const bulkRows: BulkRow[] = shown.map((row) => {
    const due = balanceDue(row.fee_total, [{ amount: row.paid }])
    return {
      id: row.id,
      label: clientName(row.client),
      csv: [
        clientName(row.client),
        stageName(row.stage),
        PATH_SHORT[row.path],
        row.employer_name ?? '',
        csvDate(row.priority_date),
        due === null ? '' : String(due),
        csvDate(row.updated_at),
        row.id,
      ],
    }
  })
  const bulk: BulkConfig = {
    page: 'eb3',
    noun: l.noun,
    status: {
      kind: 'eb3',
      label: l.changeStage,
      options: EB3_STAGES.map((value) => ({ value, label: stageName(value) })),
    },
    remove: isAdmin ? { mode: 'delete', kind: 'eb3' } : undefined,
    csvColumns: l.csv,
  }

  const views = [
    { label: l.table, href: listHref(params, { view: 'table' }), active: !isKanban },
    { label: l.kanban, href: listHref(params, { view: 'kanban' }), active: isKanban },
  ]
  const filters = isKanban
    ? [
        {
          label: l.pathFilter,
          options: [
            { label: l.consular, href: listHref(params, { branch: 'vn' }), active: params.branch === 'vn' },
            { label: l.adjustment, href: listHref(params, { branch: 'us' }), active: params.branch === 'us' },
          ],
        },
        {
          label: l.sideFilter,
          options: [
            { label: l.hidden, href: listHref(params, { showSide: false }), active: !params.showSide },
            { label: l.shown, href: listHref(params, { showSide: true }), active: params.showSide },
          ],
        },
      ]
    : [
        {
          label: l.stageFilter,
          options: [
            { label: l.allStages, href: listHref(params, { stage: null }), active: params.stage === null },
            ...EB3_STAGES.map((stage) => ({
              label: stageName(stage),
              href: listHref(params, { stage }),
              active: params.stage === stage,
            })),
          ],
        },
      ]

  return (
    <>
      <PageHeader
        flush
        icon={Plane}
        title={t.nav.eb3}
        navLabel={t.shell.breadcrumb}
        actions={
          <Button asChild size="sm">
            <Link href="/eb3/new">
              <Plus aria-hidden />
              {l.newCase}
            </Link>
          </Button>
        }
      />
      <div className="-mx-6 -mb-6">
        <ViewBar
          views={views}
          count={shown.length}
          saved={saved}
          filters={filters}
          search={{
            name: 'q',
            placeholder: l.searchPlaceholder,
            defaultValue: params.q || undefined,
            keep: {
              view: isKanban ? 'kanban' : undefined,
              stage: params.stage ?? undefined,
              branch: params.branch === 'us' ? 'us' : undefined,
              side: params.showSide ? '1' : undefined,
            },
            clearHref: listHref(params, { q: '' }),
          }}
        />
        {cases.length === 0 ? (
          <EmptyState icon={Plane} title={l.emptyNone} action={{ label: l.createFirst, href: '/eb3/new' }} />
        ) : shown.length === 0 && !isKanban ? (
          <EmptyState icon={Plane} title={l.emptyMatch} action={{ label: l.clearFilters, href: '/eb3' }} />
        ) : isKanban ? (
          <Eb3Kanban
            columns={kanbanStages(branchPath(params.branch), params.showSide)}
            cards={kanbanCases(shown, params.branch, params.showSide).map((row) => ({
              id: row.id,
              name: clientName(row.client),
              employer: row.employer_name,
              stage: row.stage,
              path: row.path,
              pd: pdOf(row, bulletin),
              daysInStage: daysInStage(row.stage_changed_at),
            }))}
          />
        ) : (
          <BulkTable key={normalizeQuery('eb3', raw)} rows={bulkRows} config={bulk}>
          <DataTable selectable columns={columns(l.columns)} footer={l.count(shown.length)}>
            {shown.map((row) => {
              const due = balanceDue(row.fee_total, [{ amount: row.paid }])
              return (
                <DataRow key={row.id}>
                  <DataSelectCell id={row.id} label={clientName(row.client)} />
                  <DataCell>
                    <NameCell
                      href={`/eb3/${row.id}`}
                      peek={{ kind: 'eb3', id: row.id }}
                      initials={row.client ? getInitials(row.client.first_name, row.client.last_name) : '?'}
                      name={clientName(row.client)}
                    />
                  </DataCell>
                  <DataCell>
                    <Eb3StageCell id={row.id} stage={row.stage} path={row.path} />
                  </DataCell>
                  <DataCell>{PATH_SHORT[row.path]}</DataCell>
                  <DataCell>
                    <Eb3FieldCell id={row.id} field="employer_name" value={row.employer_name} />
                  </DataCell>
                  <DataCell className="tabular-nums">
                    <Eb3FieldCell id={row.id} field="priority_date" value={row.priority_date} />
                  </DataCell>
                  <DataCell>
                    <PdBadge result={pdOf(row, bulletin)} />
                  </DataCell>
                  <DataCell className="tabular-nums">
                    {due === null ? <MutedText>—</MutedText> : formatCurrency(due)}
                  </DataCell>
                  <DataCell>
                    <DateCell value={row.updated_at} />
                  </DataCell>
                </DataRow>
              )
            })}
          </DataTable>
          </BulkTable>
        )}
      </div>
      {peek && <PeekPanel key={`${peek.kind}:${peek.id}`} data={peekData} />}
    </>
  )
}
