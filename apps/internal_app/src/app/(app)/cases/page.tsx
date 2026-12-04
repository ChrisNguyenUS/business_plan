import Link from 'next/link'
import { CalendarClock, FileText, FolderOpen, FolderPlus, Hash, User, CircleDot } from 'lucide-react'
import { getCases } from '@/actions/cases'
import { getSavedViewState } from '@/actions/views'
import { CASE_STATUSES, CASE_STATUS_TITLES, type CaseStatus } from '@/types'
import { PageHeader } from '@/components/layout/PageHeader'
import { ViewBar } from '@/components/ui/view-bar'
import { DataCell, DataRow, DataTable, type DataColumn } from '@/components/ui/data-table'
import { DateCell, MutedText, NameCell } from '@/components/ui/cells'
import { Chip } from '@/components/ui/chip'
import { EmptyState } from '@/components/ui/empty-state'
import { Button } from '@/components/ui/button'
import CaseStatusChip from '@/components/cases/CaseStatusChip'

export const dynamic = 'force-dynamic'

const COLUMNS: DataColumn[] = [
  { key: 'client', label: 'Client', icon: User, className: 'w-64' },
  { key: 'forms', label: 'Case type / Forms', icon: FileText },
  { key: 'status', label: 'Status', icon: CircleDot },
  { key: 'receipt', label: 'Receipt #', icon: Hash },
  { key: 'created', label: 'Created', icon: CalendarClock },
]

export default async function CasesPage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string }>
}) {
  const params = await searchParams
  const status = params.status as CaseStatus | undefined

  const [cases, saved] = await Promise.all([getCases({ status }), getSavedViewState('cases', params)])

  const views = [
    { label: 'All Cases', href: '/cases', active: !status },
    ...CASE_STATUSES.map((value) => ({
      label: CASE_STATUS_TITLES[value],
      href: `/cases?status=${value}`,
      active: value === status,
    })),
  ]

  return (
    <>
      <PageHeader
        flush
        icon={FolderOpen}
        title="Cases"
        actions={
          <Button asChild size="sm">
            <Link href="/cases/new">
              <FolderPlus aria-hidden />
              New Case
            </Link>
          </Button>
        }
      />
      <div className="-mx-6 -mb-6">
        <ViewBar views={views} count={cases.length} saved={saved} />
        {cases.length === 0 ? (
          <EmptyState
            icon={FolderOpen}
            title={status ? 'No cases with this status' : 'No cases yet'}
            action={status ? { label: 'Show all cases', href: '/cases' } : { label: 'Create new case', href: '/cases/new' }}
          />
        ) : (
          <DataTable columns={COLUMNS} footer={`${cases.length} case${cases.length !== 1 ? 's' : ''}`}>
            {cases.map((c: any) => {
              const client = c.primary_client
              const forms = c.case_forms ?? []
              const receipts = forms.filter((f: any) => f.receipt_number)
              const initials = client
                ? `${client.first_name?.[0] ?? ''}${client.last_name?.[0] ?? ''}`.toUpperCase()
                : '??'

              return (
                <DataRow key={c.id}>
                  <DataCell>
                    <NameCell
                      href={`/cases/${c.id}`}
                      initials={initials}
                      name={client ? `${client.last_name}, ${client.first_name}` : 'Unknown'}
                      sub={client?.a_number ? `A# ${client.a_number}` : `#${c.id.slice(0, 8).toUpperCase()}`}
                    />
                  </DataCell>
                  <DataCell>
                    <span className="flex items-center gap-1">
                      <span className="mr-1 text-fg-secondary capitalize">{c.case_type}</span>
                      {forms.map((f: any) => (
                        <Chip key={f.id} className="uppercase">
                          {f.form_type}
                        </Chip>
                      ))}
                    </span>
                  </DataCell>
                  <DataCell>
                    <CaseStatusChip status={c.status} />
                  </DataCell>
                  <DataCell className="font-mono text-xs">
                    {receipts.length > 0 ? (
                      receipts
                        .slice(0, 2)
                        .map((f: any) => f.receipt_number)
                        .join(', ')
                    ) : (
                      <MutedText>—</MutedText>
                    )}
                  </DataCell>
                  <DataCell>
                    <DateCell value={c.created_at} />
                  </DataCell>
                </DataRow>
              )
            })}
          </DataTable>
        )}
      </div>
    </>
  )
}
