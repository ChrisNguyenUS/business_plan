import { Plane } from 'lucide-react'
import { PageHeader } from '@/components/layout/PageHeader'
import { NewEb3CaseForm } from '@/components/eb3/NewEb3CaseForm'
import { getClientBrief } from '@/actions/jobs'
import { getEb3CasesForClient } from '@/actions/eb3'
import { getT } from '@/i18n/server'

export const dynamic = 'force-dynamic'

export default async function NewEb3CasePage({
  searchParams,
}: {
  searchParams: Promise<{ clientId?: string }>
}) {
  const { clientId } = await searchParams
  const t = await getT()
  const client = clientId ? await getClientBrief(clientId) : null
  const existing = client ? await getEb3CasesForClient(client.id) : []

  return (
    <>
      <PageHeader icon={Plane} title={t.eb3.new.title} breadcrumb={[{ label: t.nav.eb3, href: '/eb3' }]} navLabel={t.shell.breadcrumb} />
      <div className="max-w-xl">
        <NewEb3CaseForm
          initialClient={client}
          hasOpenCase={existing.some((c) => c.stage !== 'cancelled')}
        />
      </div>
    </>
  )
}
