import { notFound } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { getMe, getProspectDetail, getTeam } from '@/lib/crm/db'
import { ProspectHeader } from '@/components/prospects/ProspectHeader'
import { ProspectDetailCards } from '@/components/prospects/ProspectDetailCards'
import { PipelineCard, QuickInfoCard } from '@/components/prospects/PipelineCard'
import { Timeline } from '@/components/prospects/Timeline'
import { vi } from '@/i18n/vi'

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i

export default async function ProspectPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  if (!UUID.test(id)) notFound()
  const client = await createClient()
  const [detail, team, me] = await Promise.all([getProspectDetail(client, id), getTeam(client), getMe(client)])
  if (!detail) notFound()
  const { prospect, interactions, events } = detail
  const converted = prospect.converted_client_id !== null
  const isAdmin = me?.role === 'admin'

  return (
    <div className="flex flex-col gap-4 pb-20 md:pb-0">
      <ProspectHeader prospect={prospect} team={team} isAdmin={isAdmin}>
        {converted && <p className="text-sm text-neutral-500">{vi.detail.convertedNote}</p>}
        <div className="grid grid-cols-1 items-start gap-4 md:grid-cols-2">
          <div className="flex flex-col gap-4">
            <ProspectDetailCards prospect={prospect} team={team} meId={me?.id ?? null} isAdmin={isAdmin} readOnly={converted} />
          </div>
          <div className="flex flex-col gap-4">
            <PipelineCard prospect={prospect} />
            <QuickInfoCard prospect={prospect} talkCount={interactions.length} />
            <section className="flex flex-col gap-2">
              <h2 className="font-semibold">{vi.detail.timeline}</h2>
              <Timeline interactions={interactions} events={events} team={team} />
            </section>
          </div>
        </div>
      </ProspectHeader>
    </div>
  )
}
