import Link from 'next/link'
import { AtSign, Briefcase, Hash, Phone, Plus, Upload, UserPlus, User, Users } from 'lucide-react'
import { getClients } from '@/actions/clients'
import { getSavedViewState } from '@/actions/views'
import { isCurrentUserAdmin } from '@/lib/auth/is-admin'
import { normalizeQuery } from '@/lib/views/query'
import type { BulkConfig, BulkRow } from '@/lib/bulk/types'
import { BulkTable } from '@/components/bulk/BulkTable'
import { getInitials } from '@/lib/utils'
import type { ServiceTag } from '@/types'
import type { ChipTone } from '@/lib/ui/chip-tones'
import { PageHeader } from '@/components/layout/PageHeader'
import { ViewBar } from '@/components/ui/view-bar'
import { DataCell, DataRow, DataSelectCell, DataTable, type DataColumn } from '@/components/ui/data-table'
import { MutedText, NameCell } from '@/components/ui/cells'
import { Chip } from '@/components/ui/chip'
import { EmptyState } from '@/components/ui/empty-state'
import { Button } from '@/components/ui/button'

export const dynamic = 'force-dynamic'

const SERVICE_TONES: Record<ServiceTag, ChipTone> = {
  immigration: 'teal',
  tax: 'amber',
  insurance: 'blue',
  ai: 'purple',
}

const COLUMNS: DataColumn[] = [
  { key: 'client', label: 'Client', icon: User, className: 'w-72' },
  { key: 'phone', label: 'Phone', icon: Phone },
  { key: 'email', label: 'Email', icon: AtSign },
  { key: 'a_number', label: 'A-Number', icon: Hash },
  { key: 'services', label: 'Services', icon: Briefcase },
  { key: 'actions', label: 'Actions', icon: Plus, className: 'w-32' },
]

interface ClientListItem {
  id: string
  first_name: string
  middle_name: string | null
  last_name: string
  phone: string | null
  email: string | null
  a_number: string | null
  services_used: string[] | null
}

const clientLabel = (c: ClientListItem) => `${c.last_name}, ${c.first_name}`

function clientBulkRows(clients: ClientListItem[]): BulkRow[] {
  return clients.map((c) => ({
    id: c.id,
    label: clientLabel(c),
    csv: [
      c.last_name,
      c.first_name,
      c.middle_name ?? '',
      c.phone ?? '',
      c.email ?? '',
      c.a_number ?? '',
      (c.services_used ?? []).join(' '),
      c.id,
    ],
  }))
}

export default async function ClientsPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string }>
}) {
  const params = await searchParams
  const [clients, saved, isAdmin] = await Promise.all([
    getClients(params.q),
    getSavedViewState('clients', params),
    isCurrentUserAdmin(),
  ])
  const bulk: BulkConfig = {
    page: 'clients',
    noun: ['client', 'clients'],
    remove: isAdmin ? { mode: 'delete', kind: 'client' } : { mode: 'request', kind: 'client' },
    csvColumns: ['Last name', 'First name', 'Middle name', 'Phone', 'Email', 'A-Number', 'Services', 'ID'],
  }

  return (
    <>
      <PageHeader
        flush
        icon={Users}
        title="Clients"
        actions={
          <>
            <Button asChild variant="outline" size="sm">
              <Link href="/clients/bulk-import">
                <Upload aria-hidden />
                Bulk Import
              </Link>
            </Button>
            <Button asChild size="sm">
              <Link href="/clients/new">
                <UserPlus aria-hidden />
                New Client
              </Link>
            </Button>
          </>
        }
      />
      <div className="-mx-6 -mb-6">
        <ViewBar
          views={[{ label: params.q ? 'Search results' : 'All Clients', href: '/clients', active: true }]}
          count={clients.length}
          saved={saved}
          search={{
            name: 'q',
            placeholder: 'Search name, A-Number, phone, email…',
            defaultValue: params.q,
            clearHref: '/clients',
          }}
        />
        {clients.length === 0 ? (
          <EmptyState
            icon={Users}
            title={params.q ? `No clients matching "${params.q}"` : 'No clients yet'}
            action={params.q ? { label: 'Clear search', href: '/clients' } : { label: 'Add your first client', href: '/clients/new' }}
          />
        ) : (
          <BulkTable key={normalizeQuery('clients', params)} rows={clientBulkRows(clients as ClientListItem[])} config={bulk}>
          <DataTable selectable columns={COLUMNS} footer={`${clients.length} client${clients.length !== 1 ? 's' : ''}`}>
            {clients.map((client: any) => {
              const services: ServiceTag[] = client.services_used ?? []
              return (
                <DataRow key={client.id}>
                  <DataSelectCell id={client.id} label={`${client.last_name}, ${client.first_name}`} />
                  <DataCell>
                    <NameCell
                      href={`/clients/${client.id}`}
                      initials={getInitials(client.first_name, client.last_name)}
                      name={`${client.last_name}, ${client.first_name}${client.middle_name ? ` ${client.middle_name}` : ''}`}
                    />
                  </DataCell>
                  <DataCell title={client.phone ?? undefined}>
                    {client.phone ? <Chip><span className="truncate">{client.phone}</span></Chip> : <MutedText>—</MutedText>}
                  </DataCell>
                  <DataCell title={client.email ?? undefined}>
                    {client.email ? <Chip><span className="truncate">{client.email}</span></Chip> : <MutedText>—</MutedText>}
                  </DataCell>
                  <DataCell className="font-mono text-xs">
                    {client.a_number ? `A# ${client.a_number}` : <MutedText>—</MutedText>}
                  </DataCell>
                  <DataCell>
                    {services.length === 0 ? (
                      <MutedText>None</MutedText>
                    ) : (
                      <span className="flex gap-1">
                        {services.map((s) => (
                          <Chip key={s} tone={SERVICE_TONES[s] ?? 'gray'} className="capitalize">
                            {s}
                          </Chip>
                        ))}
                      </span>
                    )}
                  </DataCell>
                  <DataCell>
                    <Link
                      href={`/cases/new?clientId=${client.id}`}
                      className="inline-flex items-center gap-1 text-xs text-fg-secondary hover:text-fg hover:underline"
                    >
                      <Plus className="size-3" aria-hidden />
                      New Case
                    </Link>
                  </DataCell>
                </DataRow>
              )
            })}
          </DataTable>
          </BulkTable>
        )}
      </div>
    </>
  )
}
