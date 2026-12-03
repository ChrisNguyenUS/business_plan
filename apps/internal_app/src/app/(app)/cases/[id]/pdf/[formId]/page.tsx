import { CircleCheck, Download, FolderOpen, Share2, TriangleAlert } from 'lucide-react'
import { PageHeader } from '@/components/layout/PageHeader'
import { Button } from '@/components/ui/button'
import { createClient } from '@/lib/supabase/server'
import { notFound } from 'next/navigation'
import Link from 'next/link'

export const dynamic = 'force-dynamic'

export default async function PDFGeneratorPage({
  params,
}: {
  params: Promise<{ id: string; formId: string }>
}) {
  const { id: caseId, formId } = await params
  const supabase = await createClient()

  const { data: caseForm } = await supabase
    .from('case_forms')
    .select('*, case:cases(primary_client_id)')
    .eq('id', formId)
    .single()

  if (!caseForm) notFound()

  const formType = caseForm.form_type?.toUpperCase() || 'Form'

  return (
    <>
      <PageHeader
        icon={FolderOpen}
        title={`PDF — ${formType}`}
        breadcrumb={[
          { label: 'Cases', href: '/cases' },
          { label: `MOS-${caseId.split('-')[0].toUpperCase()}`, href: `/cases/${caseId}` },
        ]}
        actions={
          <>
            <Button variant="ghost" size="sm">
              <Share2 aria-hidden />
              Share
            </Button>
            <Button asChild size="sm">
              <a href={`/api/pdf/${formId}?caseId=${caseId}`} download>
                <Download aria-hidden />
                Download PDF
              </a>
            </Button>
          </>
        }
      />
    <div className="flex flex-col">
      {/* Content Canvas */}
      <div className="grid grid-cols-12 gap-6 h-[calc(100vh-7rem)]">
        {/* Left Column: PDF Preview */}
        <div className="col-span-12 lg:col-span-8 flex flex-col items-center overflow-y-auto">
          <div className="w-full max-w-3xl flex-1 bg-background rounded-md p-0 border border-line relative overflow-hidden">
            <iframe
              src={`/api/pdf/${formId}?caseId=${caseId}`}
              className="w-full h-full border-0 absolute inset-0"
              title={`${formType} PDF Preview`}
            />
          </div>
        </div>

        {/* Right Column: Settings */}
        <div className="col-span-12 lg:col-span-4 h-full flex flex-col">
          <div className="bg-background rounded-lg border border-line p-6 flex flex-col h-full">
            <h2 className="text-sm font-medium text-fg mb-4">Mapping Configuration</h2>
            
            <div className="space-y-4 flex-1 overflow-y-auto">
              <div className="flex items-start gap-3 p-3 rounded-lg border border-green-100 bg-[#F0FDF4]">
                <CircleCheck className="size-4 text-green-600" aria-hidden />
                <div>
                  <p className="text-sm font-semibold text-fg">Petitioner Data</p>
                  <p className="text-xs text-fg-secondary mt-1">Successfully mapped 42 fields.</p>
                </div>
              </div>

              <div className="flex items-start gap-3 p-3 rounded-lg border border-green-100 bg-[#F0FDF4]">
                <CircleCheck className="size-4 text-green-600" aria-hidden />
                <div>
                  <p className="text-sm font-semibold text-fg">Beneficiary Data</p>
                  <p className="text-xs text-fg-secondary mt-1">Successfully mapped 38 fields.</p>
                </div>
              </div>

              <div className="flex items-start gap-3 p-3 rounded-lg border border-amber-200 bg-[#FEF3C7]">
                <TriangleAlert className="size-4 text-amber-600" aria-hidden />
                <div>
                  <p className="text-sm font-semibold text-fg">Missing Required Fields</p>
                  <p className="text-xs text-fg-secondary mt-1">3 fields are empty and couldn't be mapped. Click to review in client profile.</p>
                  <Link href={`/clients/${caseForm.case.primary_client_id}`} className="text-xs font-medium text-amber-700 mt-2 hover:underline inline-block">Review Profile</Link>
                </div>
              </div>
            </div>

            <div className="pt-6 border-t border-line mt-auto">
              <p className="text-xs text-fg-tertiary mb-4">Note: The preview utilizes a flattened PDF form. Editable fields are locked.</p>
              <Button disabled variant="outline" className="w-full">
                Refresh Mapping Data
              </Button>
            </div>
          </div>
        </div>
      </div>
    </div>
    </>
  )
}
