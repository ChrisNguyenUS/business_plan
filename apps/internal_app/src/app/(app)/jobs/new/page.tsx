import { BriefcaseBusiness } from 'lucide-react'
import { PageHeader } from '@/components/layout/PageHeader'
import { getClientBrief, getJobTemplates } from '@/actions/jobs'
import NewJobForm from '@/components/jobs/NewJobForm'
import { getT } from '@/i18n/server'

export const dynamic = 'force-dynamic'

export default async function NewJobPage({
  searchParams,
}: {
  searchParams: Promise<{ client_id?: string }>
}) {
  const { client_id } = await searchParams
  const t = await getT()
  const templates = await getJobTemplates()

  // ?client_id= pre-selects a client (the "New Job" link on a client's page).
  // getClientBrief ignores anything that is not a real uuid, so a mangled link
  // just shows an empty picker.
  const client = client_id ? await getClientBrief(client_id) : null
  const initialClient = client
    ? { id: client.id, name: `${client.first_name} ${client.last_name}` }
    : null

  return (
    <>
      <PageHeader
        icon={BriefcaseBusiness}
        title={t.jobs.newPage.title}
        breadcrumb={[{ label: t.nav.jobs, href: '/jobs' }]}
        navLabel={t.shell.breadcrumb}
        actions={
          <span className="text-xs text-fg-tertiary">
            {t.jobs.newPage.hint}
          </span>
        }
      />
      <div className="space-y-6">
        <NewJobForm templates={templates} initialClient={initialClient} />
      </div>
    </>
  )
}
