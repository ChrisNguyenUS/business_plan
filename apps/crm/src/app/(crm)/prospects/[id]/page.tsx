import { notFound } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { DEFAULT_TIMEZONE, getProspectDetail, listProspectMessages } from '@/lib/crm/db'
import { currentMe, currentTeam } from '@/lib/auth/session'
import { ProspectHeader } from '@/components/prospects/ProspectHeader'
import { PipelineCard, QuickInfoCard } from '@/components/prospects/PipelineCard'
import { CustomerContactCard } from '@/components/prospects/detail/CustomerContactCard'
import { LeadSourceCard } from '@/components/prospects/detail/LeadSourceCard'
import { CustomerFamilyCard } from '@/components/prospects/detail/CustomerFamilyCard'
import { CustomerNotesCard } from '@/components/prospects/detail/CustomerNotesCard'
import { DetailTabs } from '@/components/prospects/detail/DetailTabs'
import { chicagoDay } from '@/lib/followup/status'
import { dayToIso } from '@/lib/crm/tz'
import { ActivityFeed } from '@/components/prospects/ActivityFeed'
import { talkStats } from '@/lib/crm/activity'
import { callStats } from '@/lib/crm/calls'
import { MessagesCard } from '@/components/chat/MessagesCard'
import { teamNames } from '@/lib/crm/team'
import { vi } from '@/i18n/vi'
import { isUuid } from '@/lib/crm/validate'


export default async function ProspectPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ do?: string }> }) {
  const [{ id }, { do: open }] = await Promise.all([params, searchParams])
  if (!isUuid(id)) notFound()
  const client = await createClient()
  const [detail, team, me, messages] = await Promise.all([getProspectDetail(client, id), currentTeam(), currentMe(), listProspectMessages(client, id)])
  if (!detail) notFound()
  const { prospect, interactions, events, ownerEvents, followUps, noteRevisions, interactionRevisions, edits } = detail
  const openTask = followUps.find((f) => f.status === 'open') ?? null
  const stats = talkStats(interactions)
  const now = new Date()
  const nowIso = now.toISOString() // one clock for server and client render
  const today = dayToIso(chicagoDay(now)) // Chicago date for children's ages
  const converted = prospect.converted_client_id !== null
  const isAdmin = me?.role === 'admin'

  return (
    <div className="flex flex-col gap-4 pb-20 md:pb-0">
      <ProspectHeader prospect={prospect} team={team} isAdmin={isAdmin} openLog={open === 'log'}>
        {converted && <p className="text-sm text-neutral-500">{vi.detail.convertedNote}</p>}
        <DetailTabs
          initial={open === 'followup' ? 'pipeline' : open === 'chat' ? 'messages' : 'info'}
          info={<>
            <CustomerContactCard prospect={prospect} readOnly={converted} />
            <LeadSourceCard prospect={prospect} team={team} isAdmin={isAdmin} readOnly={converted} />
            <CustomerFamilyCard prospect={prospect} readOnly={converted} today={today} />
            <CustomerNotesCard prospect={prospect} revisions={noteRevisions} team={team} readOnly={converted} />
          </>}
          pipeline={<>
            <PipelineCard prospect={prospect} task={openTask} team={team} openSchedule={open === 'followup'} nowIso={nowIso} />
            <QuickInfoCard total={stats.total} calls={callStats(interactions)} last={stats.last} task={openTask} chatAt={prospect.last_human_reply_at ?? null} />
          </>}
          messages={<MessagesCard prospectId={prospect.id} readOnly={converted} messages={messages} customerName={prospect.full_name} names={teamNames(team)} tz={me?.timezone ?? DEFAULT_TIMEZONE} workspaceId={process.env.CHATBOTX_WORKSPACE_ID ?? process.env.NEXT_PUBLIC_CHATBOTX_WORKSPACE_ID} />}
          activity={
            <ActivityFeed
              interactions={interactions}
              events={events}
              ownerEvents={ownerEvents}
              followUps={followUps}
              noteRevisions={noteRevisions}
              interactionRevisions={interactionRevisions}
              edits={edits}
              messages={messages}
              team={team}
              meId={me?.id ?? null}
              isAdmin={isAdmin}
            />
          }
        />
      </ProspectHeader>
    </div>
  )
}
