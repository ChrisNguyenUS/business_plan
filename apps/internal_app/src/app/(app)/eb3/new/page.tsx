import { Plane } from 'lucide-react'
import { PageHeader } from '@/components/layout/PageHeader'
import { NewEb3CaseForm } from '@/components/eb3/NewEb3CaseForm'
import { getClientBrief } from '@/actions/jobs'
import { getEb3CasesForClient } from '@/actions/eb3'

export const dynamic = 'force-dynamic'

export default async function NewEb3CasePage({
  searchParams,
}: {
  searchParams: Promise<{ clientId?: string }>
}) {
  const { clientId } = await searchParams
  const client = clientId ? await getClientBrief(clientId) : null
  const existing = client ? await getEb3CasesForClient(client.id) : []

  return (
    <>
      <PageHeader icon={Plane} title="New EB-3 case" breadcrumb={[{ label: 'EB-3', href: '/eb3' }]} />
      <div className="max-w-xl">
        <NewEb3CaseForm
          initialClient={client}
          hasOpenCase={existing.some((c) => c.stage !== 'cancelled')}
        />
      </div>
    </>
  )
}
