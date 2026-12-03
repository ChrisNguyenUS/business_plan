import { ArrowRight, FileText, Inbox } from 'lucide-react'
import { createClient } from '@/lib/supabase/server'
import Link from 'next/link'
import { PageHeader } from '@/components/layout/PageHeader'
import { Button } from '@/components/ui/button'

export const dynamic = 'force-dynamic'

export default async function GlobalPDFGeneratorPage() {
  const supabase = await createClient()

  // Fetch recent cases with their forms
  const { data: recentCases } = await supabase
    .from('cases')
    .select('*, primary_client:clients!cases_primary_client_id_fkey(first_name, last_name, a_number), case_forms(*)')
    .order('created_at', { ascending: false })
    .limit(10)

  return (
    <>
      <PageHeader
        icon={FileText}
        title="PDF Generator"
        actions={
          <span className="text-xs text-fg-tertiary">
            Select a recent case and form to generate a native USCIS ACROForm.
          </span>
        }
      />
    <div className="max-w-4xl space-y-6">

      <div className="bg-background rounded-lg overflow-hidden border border-line">
        <div className="px-4 py-3 border-b border-line">
          <h2 className="text-sm font-medium text-fg">Recent Case Forms</h2>
        </div>
        
        <div className="divide-y divide-line-light">
          {(recentCases || []).map(c => {
            const clientName = `${(c.primary_client as any)?.first_name} ${(c.primary_client as any)?.last_name}`
            const forms = c.case_forms as any[]
            
            if (!forms || forms.length === 0) return null
            
            return forms.map(form => (
              <div key={form.id} className="flex items-center justify-between px-4 py-3 hover:bg-surface-secondary transition-colors">
                <div className="flex items-center gap-4">
                  <div className="size-8 rounded-md bg-brand-soft text-primary flex items-center justify-center shrink-0">
                    <FileText className="size-4" aria-hidden />
                  </div>
                  <div>
                    <p className="text-sm font-medium text-fg">
                      Form {form.form_type.toUpperCase()}
                      <span className="mx-2 text-fg-light">|</span>
                      <span className="font-medium text-fg-secondary">{clientName}</span>
                    </p>
                    <p className="text-xs text-fg-tertiary mt-0.5">Case ID: {c.id.split('-')[0]} • Added {new Date(form.created_at).toLocaleDateString()}</p>
                  </div>
                </div>
                
                <Button asChild size="sm">
                  <Link href={`/cases/${c.id}/pdf/${form.id}`}>
                    Generate PDF
                    <ArrowRight aria-hidden />
                  </Link>
                </Button>
              </div>
            ))
          })}
          
          {(!recentCases || recentCases.length === 0) && (
            <div className="px-6 py-12 text-center">
              <Inbox className="mx-auto size-8 text-fg-light mb-3" strokeWidth={1.6} aria-hidden />
              <p className="text-fg-secondary font-medium">No forms available for generation.</p>
            </div>
          )}
        </div>
      </div>
    </div>
    </>
  )
}
