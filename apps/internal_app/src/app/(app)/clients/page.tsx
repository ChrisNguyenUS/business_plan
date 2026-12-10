import { parsePeek } from '@/lib/peek/param'
import { loadPeek } from '@/lib/peek/load'
import { PeekPanel } from '@/components/peek/PeekPanel'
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
import { ClientFieldCell } from '@/components/inline/cells'
import { EmptyState } from '@/components/ui/empty-state'
import { Button } from '@/components/ui/button'
import { AskAiButton } from '@/components/ai/AskAiButton'
import { getT } from '@/i18n/server'
import type { Dictionary } from '@/i18n/dictionaries'

export const dynamic = 'force-dynamic'

const SERVICE_TONES: Record<ServiceTag, ChipTone> = {
  immigration: 'teal',
  tax: 'amber',
  insurance: 'blue',
  ai: 'purple',
}

function columns(c: Dictionary['clients']['list']['columns']): DataColumn[] {
  return [
    { key: 'client', label: c.client, icon: User, className: 'w-72' },
    { key: 'phone', label: c.phone, icon: Phone },
    { key: 'email', label: c.email, icon: AtSign },
    { key: 'a_number', label: c.aNumber, icon: Hash },
    { key: 'services', label: c.services, icon: Briefcase },
    { key: 'actions', label: c.actions, icon: Plus, className: 'w-32' },
  ]
}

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
  searchParams: Promise<{ q?: string; peek?: string | string[] }>
}) {
  const params = await searchParams
  const t = await getT()
  const l = t.clients.list
  const peek = parsePeek(params.peek)
  const adminCheck = isCurrentUserAdmin()
  const [clients, saved, isAdmin, peekData] = await Promise.all([
    getClients(params.q),
    getSavedViewState('clients', params),
    adminCheck,
    peek ? adminCheck.then((admin) => loadPeek(peek, admin)) : Promise.resolve(null),
  ])
  const bulk: BulkConfig = {
    page: 'clients',
    noun: l.noun,
    remove: isAdmin ? { mode: 'delete', kind: 'client' } : { mode: 'request', kind: 'client' },
    csvColumns: l.csv,
  }

  return (
    <>
      <PageHeader
        flush
        icon={Users}
        title={t.nav.clients}
        navLabel={t.shell.breadcrumb}
        actions={
          <>
            <AskAiButton
              label={l.newFromNote}
              prefill={'Tạo khách mới từ note sau:\n'}
              className="h-7 rounded-lg border border-border bg-background px-2.5 text-[0.8rem] font-medium hover:bg-muted"
            />
            <Button asChild variant="outline" size="sm">
              <Link href="/clients/bulk-import">
                <Upload aria-hidden />
                {l.bulkImport}
              </Link>
            </Button>
            <Button asChild size="sm">
              <Link href="/clients/new">
                <UserPlus aria-hidden />
                {l.newClient}
              </Link>
            </Button>
          </>
        }
      />
      <div className="-mx-6 -mb-6">
        <ViewBar
          views={[{ label: params.q ? l.searchResults : l.allClients, href: '/clients', active: true }]}
          count={clients.length}
          saved={saved}
          search={{
            name: 'q',
            placeholder: l.searchPlaceholder,
            defaultValue: params.q,
            clearHref: '/clients',
          }}
        />
        {clients.length === 0 ? (
          <EmptyState
            icon={Users}
            title={params.q ? l.emptyMatching(params.q) : l.emptyNone}
            action={params.q ? { label: l.clearSearch, href: '/clients' } : { label: l.addFirst, href: '/clients/new' }}
          />
        ) : (
          <BulkTable key={normalizeQuery('clients', params)} rows={clientBulkRows(clients as ClientListItem[])} config={bulk}>
          <DataTable selectable columns={columns(l.columns)} footer={l.count(clients.length)}>
            {clients.map((client: any) => {
              const services: ServiceTag[] = client.services_used ?? []
              return (
                <DataRow key={client.id}>
                  <DataSelectCell id={client.id} label={`${client.last_name}, ${client.first_name}`} />
                  <DataCell>
                    <NameCell
                      href={`/clients/${client.id}`}
                      peek={{ kind: 'client', id: client.id }}
                      initials={getInitials(client.first_name, client.last_name)}
                      name={`${client.last_name}, ${client.first_name}${client.middle_name ? ` ${client.middle_name}` : ''}`}
                    />
                  </DataCell>
                  <DataCell>
                    <ClientFieldCell id={client.id} field="phone" value={client.phone} />
                  </DataCell>
                  <DataCell>
                    <ClientFieldCell id={client.id} field="email" value={client.email} />
                  </DataCell>
                  <DataCell className="font-mono text-xs">
                    <ClientFieldCell id={client.id} field="a_number" value={client.a_number} />
                  </DataCell>
                  <DataCell>
                    {services.length === 0 ? (
                      <MutedText>{t.common.none}</MutedText>
                    ) : (
                      <span className="flex gap-1">
                        {services.map((s) => (
                          <Chip key={s} tone={SERVICE_TONES[s] ?? 'gray'}>
                            {t.clients.services[s] ?? s}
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
                      {l.newCase}
                    </Link>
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
