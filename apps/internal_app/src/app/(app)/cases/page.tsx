import { parsePeek } from '@/lib/peek/param'
import { loadPeek } from '@/lib/peek/load'
import { PeekPanel } from '@/components/peek/PeekPanel'
import Link from 'next/link'
import { CalendarClock, FileText, FolderOpen, FolderPlus, Hash, User, CircleDot } from 'lucide-react'
import { getCases } from '@/actions/cases'
import { getSavedViewState } from '@/actions/views'
import { isCurrentUserAdmin } from '@/lib/auth/is-admin'
import { normalizeQuery } from '@/lib/views/query'
import { csvDate } from '@/lib/bulk/csv'
import type { BulkConfig, BulkRow } from '@/lib/bulk/types'
import { BulkTable } from '@/components/bulk/BulkTable'
import { CASE_STATUSES, CASE_STATUS_TITLES, type CaseStatus } from '@/types'
import { getT } from '@/i18n/server'
import type { Dictionary } from '@/i18n/dictionaries'
import { PageHeader } from '@/components/layout/PageHeader'
import { ViewBar } from '@/components/ui/view-bar'
import { DataCell, DataRow, DataSelectCell, DataTable, type DataColumn } from '@/components/ui/data-table'
import { DateCell, NameCell } from '@/components/ui/cells'
import { Chip } from '@/components/ui/chip'
import { EmptyState } from '@/components/ui/empty-state'
import { Button } from '@/components/ui/button'
import { CaseStatusCell, ReceiptCell } from '@/components/inline/cells'

export const dynamic = 'force-dynamic'

function columns(c: Dictionary['cases']['list']['columns']): DataColumn[] {
  return [
    { key: 'client', label: c.client, icon: User, className: 'w-64' },
    { key: 'forms', label: c.forms, icon: FileText },
    { key: 'status', label: c.status, icon: CircleDot },
    { key: 'receipt', label: c.receipt, icon: Hash },
    { key: 'created', label: c.created, icon: CalendarClock },
  ]
}

interface CaseListItem {
  id: string
  case_type: string | null
  status: CaseStatus
  created_at: string | null
  primary_client: { first_name: string; last_name: string } | null
  case_forms: { id: string; form_type: string; receipt_number: string | null }[] | null
}

const caseLabel = (c: CaseListItem, unknown: string) =>
  c.primary_client ? `${c.primary_client.last_name}, ${c.primary_client.first_name}` : unknown

function caseBulkRows(cases: CaseListItem[], t: Dictionary): BulkRow[] {
  return cases.map((c) => {
    const forms = c.case_forms ?? []
    return {
      id: c.id,
      label: caseLabel(c, t.cases.list.unknown),
      csv: [
        caseLabel(c, t.cases.list.unknown),
        c.case_type ?? '',
        forms.map((f) => f.form_type.toUpperCase()).join(' '),
        t.statuses.case[c.status] ?? CASE_STATUS_TITLES[c.status] ?? c.status,
        forms.map((f) => f.receipt_number).filter(Boolean).join(' '),
        csvDate(c.created_at),
        c.id,
      ],
    }
  })
}

export default async function CasesPage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string; peek?: string | string[] }>
}) {
  const params = await searchParams
  const t = await getT()
  const l = t.cases.list
  const status = params.status as CaseStatus | undefined

  const peek = parsePeek(params.peek)
  const adminCheck = isCurrentUserAdmin()
  const [cases, saved, isAdmin, peekData] = await Promise.all([
    getCases({ status }),
    getSavedViewState('cases', params),
    adminCheck,
    peek ? adminCheck.then((admin) => loadPeek(peek, admin)) : Promise.resolve(null),
  ])
  const bulk: BulkConfig = {
    page: 'cases',
    noun: l.noun,
    status: {
      kind: 'case',
      label: l.changeStatus,
      options: CASE_STATUSES.map((value) => ({ value, label: t.statuses.case[value] ?? CASE_STATUS_TITLES[value] })),
    },
    remove: isAdmin ? { mode: 'delete', kind: 'case' } : { mode: 'request', kind: 'case' },
    csvColumns: l.csv,
  }

  const views = [
    { label: l.allCases, href: '/cases', active: !status },
    ...CASE_STATUSES.map((value) => ({
      label: t.statuses.case[value] ?? CASE_STATUS_TITLES[value],
      href: `/cases?status=${value}`,
      active: value === status,
    })),
  ]

  return (
    <>
      <PageHeader
        flush
        icon={FolderOpen}
        title={t.nav.cases}
        navLabel={t.shell.breadcrumb}
        actions={
          <Button asChild size="sm">
            <Link href="/cases/new">
              <FolderPlus aria-hidden />
              {l.newCase}
            </Link>
          </Button>
        }
      />
      <div className="-mx-6 -mb-6">
        <ViewBar views={views} count={cases.length} saved={saved} />
        {cases.length === 0 ? (
          <EmptyState
            icon={FolderOpen}
            title={status ? l.emptyStatus : l.emptyNone}
            action={status ? { label: l.showAll, href: '/cases' } : { label: l.createNew, href: '/cases/new' }}
          />
        ) : (
          <BulkTable key={normalizeQuery('cases', params)} rows={caseBulkRows(cases as unknown as CaseListItem[], t)} config={bulk}>
          <DataTable selectable columns={columns(l.columns)} footer={l.count(cases.length)}>
            {cases.map((c: any) => {
              const client = c.primary_client
              const forms = c.case_forms ?? []
              const initials = client
                ? `${client.first_name?.[0] ?? ''}${client.last_name?.[0] ?? ''}`.toUpperCase()
                : '??'

              return (
                <DataRow key={c.id}>
                  <DataSelectCell id={c.id} label={caseLabel(c, l.unknown)} />
                  <DataCell>
                    <NameCell
                      href={`/cases/${c.id}`}
                      peek={{ kind: 'case', id: c.id }}
                      initials={initials}
                      name={client ? `${client.last_name}, ${client.first_name}` : l.unknown}
                      sub={client?.a_number ? `A# ${client.a_number}` : `#${c.id.slice(0, 8).toUpperCase()}`}
                    />
                  </DataCell>
                  <DataCell>
                    <span className="flex items-center gap-1">
                      <span className="mr-1 text-fg-secondary capitalize">{t.cases.types[c.case_type] ?? c.case_type}</span>
                      {forms.map((f: any) => (
                        <Chip key={f.id} className="uppercase">
                          {f.form_type}
                        </Chip>
                      ))}
                    </span>
                  </DataCell>
                  <DataCell>
                    <CaseStatusCell id={c.id} status={c.status} />
                  </DataCell>
                  <DataCell>
                    <ReceiptCell
                      caseId={c.id}
                      forms={forms.map((f: { id: string; form_type: string; receipt_number: string | null }) => ({
                        id: f.id,
                        formType: f.form_type,
                        receipt: f.receipt_number,
                      }))}
                    />
                  </DataCell>
                  <DataCell>
                    <DateCell value={c.created_at} />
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
