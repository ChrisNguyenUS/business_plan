import { UserPlus, Users } from 'lucide-react'
import { PageHeader } from '@/components/layout/PageHeader'
import { notFound, redirect } from 'next/navigation'
import { ClientForm } from '@/components/clients/ClientForm'
import { isAiConfigured } from '@/lib/ai/openrouter'
import { getLeadConversion, getLeadPrefill } from '@/actions/leads'

export const dynamic = 'force-dynamic'

export default async function NewClientPage({
  searchParams,
}: {
  searchParams: Promise<{ fromLead?: string }>
}) {
  const { fromLead } = await searchParams

  let prefill: Awaited<ReturnType<typeof getLeadPrefill>> = null
  if (fromLead !== undefined) {
    // Already converted → go to that client instead of offering a duplicate.
    const existing = await getLeadConversion(fromLead)
    if (existing) redirect(`/clients/${existing}`)
    // Bad id, staff/admin account, or hidden by RLS.
    prefill = await getLeadPrefill(fromLead)
    if (!prefill) notFound()
  }

  return (
    <>
      <PageHeader
        icon={Users}
        title="New client"
        breadcrumb={[{ label: 'Clients', href: '/clients' }]}
        actions={
          <span className="text-xs text-fg-tertiary">
            Create a client profile — enter once, reuse across all cases
          </span>
        }
      />
    <div className="space-y-6">
      {prefill && (
        <div className="flex items-center gap-2 p-4 rounded-lg bg-brand-soft text-sm text-primary">
          <UserPlus className="size-3.5" aria-hidden />
          <span>
            Converting N400Ready lead <strong>{prefill.displayName}</strong> — check the details
            and enter date of birth to finish.
          </span>
        </div>
      )}
      {prefill?.nameSplitFrom && (
        <p className="text-sm text-fg-secondary -mt-3">
          Name filled from “{prefill.nameSplitFrom}” — check first/last order.
        </p>
      )}
      <div
        className="bg-background rounded-lg p-6 border border-line"
      >
        <ClientForm
          defaultValues={prefill?.values}
          sourceLeadId={prefill ? fromLead : undefined}
          aiEnabled={isAiConfigured()}
        />
      </div>
    </div>
    </>
  )
}
