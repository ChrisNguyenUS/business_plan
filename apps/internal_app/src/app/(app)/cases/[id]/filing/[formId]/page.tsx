import { createClient } from '@/lib/supabase/server'
import { notFound } from 'next/navigation'
import { FolderOpen } from 'lucide-react'
import { PageHeader } from '@/components/layout/PageHeader'
import { getForm } from '@/lib/forms'
import { CopyPasteScreen } from '@/components/filing/CopyPasteScreen'
import { getT } from '@/i18n/server'

export const dynamic = 'force-dynamic'

export default async function FilingScreenPage({
  params,
}: {
  params: Promise<{ id: string; formId: string }>
}) {
  const { id: caseId, formId } = await params
  const t = await getT()
  const supabase = await createClient()

  // Get case form
  const { data: caseForm, error: formError } = await supabase
    .from('case_forms')
    .select('*, case:cases(primary_client_id, secondary_client_id)')
    .eq('id', formId)
    .single()

  if (formError || !caseForm) notFound()

  // Get client data
  const { data: client } = await supabase
    .from('clients')
    .select('*')
    .eq('id', (caseForm.case as any).primary_client_id)
    .single()

  if (!client) notFound()

  const formDef = getForm(caseForm.form_type)
  if (!formDef) {
    return (
      <div className="p-8 text-center text-fg-secondary">
        {t.cases.filing.noDefinition(caseForm.form_type)}
      </div>
    )
  }

  return (
    <>
      <PageHeader
        icon={FolderOpen}
        title={t.cases.filing.title(caseForm.form_type?.toUpperCase())}
        breadcrumb={[
          { label: t.nav.cases, href: '/cases' },
          { label: `${client.first_name} ${client.last_name}`, href: `/cases/${caseId}` },
        ]}
        navLabel={t.shell.breadcrumb}
      />
      <div className="flex flex-col">
        <CopyPasteScreen formDef={formDef} client={client} caseId={caseId} />
      </div>
    </>
  )
}
