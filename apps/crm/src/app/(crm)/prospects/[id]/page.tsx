import { notFound } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { getProspectDetail } from '@/lib/crm/db'
import { currentMe, currentTeam } from '@/lib/auth/session'
import { ProspectHeader } from '@/components/prospects/ProspectHeader'
import { ProspectDetailCards } from '@/components/prospects/ProspectDetailCards'
import { PipelineCard, QuickInfoCard } from '@/components/prospects/PipelineCard'
import { NotesCard } from '@/components/prospects/NotesCard'
import { ActivityFeed } from '@/components/prospects/ActivityFeed'
import { talkStats } from '@/lib/crm/activity'
import { vi } from '@/i18n/vi'

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i

export default async function ProspectPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ do?: string }> }) {
  const [{ id }, { do: open }] = await Promise.all([params, searchParams])
  if (!UUID.test(id)) notFound()
  const client = await createClient()
  const [detail, team, me] = await Promise.all([getProspectDetail(client, id), currentTeam(), currentMe()])
  if (!detail) notFound()
  const { prospect, interactions, events, ownerEvents, followUps, noteRevisions, interactionRevisions } = detail
  const openTask = followUps.find((f) => f.status === 'open') ?? null
  const stats = talkStats(interactions)
  const nowIso = new Date().toISOString() // one clock for server and client render
  const converted = prospect.converted_client_id !== null
  const isAdmin = me?.role === 'admin'

  return (
    <div className="flex flex-col gap-4 pb-20 md:pb-0">
      <ProspectHeader prospect={prospect} team={team} isAdmin={isAdmin} openLog={open === 'log'}>
        {converted && <p className="text-sm text-neutral-500">{vi.detail.convertedNote}</p>}
        <div className="grid grid-cols-1 items-start gap-4 md:grid-cols-2">
          <div className="flex flex-col gap-4">
            <ProspectDetailCards prospect={prospect} team={team} meId={me?.id ?? null} isAdmin={isAdmin} readOnly={converted} />
            <NotesCard prospect={prospect} revisions={noteRevisions} team={team} readOnly={converted} />
          </div>
          <div className="flex flex-col gap-4">
            <PipelineCard prospect={prospect} task={openTask} team={team} openSchedule={open === 'followup'} nowIso={nowIso} />
            <QuickInfoCard total={stats.total} last={stats.last} task={openTask} />
            <ActivityFeed
              interactions={interactions}
              events={events}
              ownerEvents={ownerEvents}
              followUps={followUps}
              noteRevisions={noteRevisions}
              interactionRevisions={interactionRevisions}
              team={team}
              meId={me?.id ?? null}
              isAdmin={isAdmin}
            />
          </div>
        </div>
      </ProspectHeader>
    </div>
  )
}
