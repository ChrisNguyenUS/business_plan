import { Users } from 'lucide-react'
import { PageHeader } from '@/components/layout/PageHeader'
import { getClient } from '@/actions/clients'
import { ClientForm } from '@/components/clients/ClientForm'
import { isAiConfigured } from '@/lib/ai/openrouter'
import { notFound } from 'next/navigation'
import { getT } from '@/i18n/server'

export default async function EditClientPage({
  params,
}: {
  params: Promise<{ id: string }>
}) {
  const { id } = await params
  const t = await getT()
  const client = await getClient(id).catch(() => null)
  if (!client) notFound()

  return (
    <>
      <PageHeader
        icon={Users}
        title={t.clients.pages.editTitle}
        navLabel={t.shell.breadcrumb}
        breadcrumb={[
          { label: t.nav.clients, href: '/clients' },
          { label: `${client.first_name} ${client.last_name}`, href: `/clients/${client.id}` },
        ]}
        actions={<span className="text-xs text-fg-tertiary">{t.clients.pages.editSubtitle}</span>}
      />
    <div className="space-y-6">
      <div
        className="bg-background rounded-lg p-6 border border-line"
      >
        <ClientForm defaultValues={client} clientId={client.id} aiEnabled={isAiConfigured()} />
      </div>
    </div>
    </>
  )
}
