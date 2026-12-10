import { BadgeCheck, EyeOff, TrendingUp, UserPlus } from 'lucide-react'
import { PageHeader } from '@/components/layout/PageHeader'
import { FavoriteButton } from '@/components/views/FavoriteButton'
import { getIsFavorite } from '@/actions/views'
import { Button } from '@/components/ui/button'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import {
  getLead,
  getLeadConversion,
  getLeadHiddenAt,
  getLeadProfiling,
  getLeadTimeline,
  getLeadWeakSection,
} from '@/actions/leads'
import LeadTimeline from '@/components/leads/LeadTimeline'
import LeadSummaryPanel from '@/components/leads/LeadSummaryPanel'
import LeadKpis from '@/components/leads/LeadKpis'
import LeadActivityChart from '@/components/leads/LeadActivityChart'
import LeadProfilingCard from '@/components/leads/LeadProfilingCard'
import HideLeadButton from '@/components/leads/HideLeadButton'
import RequestDeletionButton from '@/components/deletion/RequestDeletionButton'
import PendingRequestBanner from '@/components/deletion/PendingRequestBanner'
import { getPendingRequestFor } from '@/actions/deletion-requests'
import { isCurrentUserAdmin } from '@/lib/auth/is-admin'
import { groupTimeline, summarizeActivity } from '@/lib/n400/activity'
import { answersFromLead, describeProfiling, questionsOf } from '@/lib/n400/profiling-status'
import { RecordVisit } from '@/components/search/RecordVisit'
import { getLang } from '@/i18n/server'
import { dictionaryFor } from '@/i18n/dictionaries'
import { formatStamp } from '@/i18n/format'

export const dynamic = 'force-dynamic'

export default async function LeadDetailPage({
  params,
}: {
  params: Promise<{ userId: string }>
}) {
  const { userId } = await params
  const lang = await getLang()
  const t = dictionaryFor(lang).leads

  const lead = await getLead(userId)
  // Missing row and RLS-filtered row are the same thing from here.
  if (!lead) notFound()

  const [timeline, weakSection, profiling, clientId, hiddenAt, isAdmin, pendingRequest, starred] = await Promise.all([
    getLeadTimeline(userId),
    getLeadWeakSection(userId),
    getLeadProfiling(userId),
    getLeadConversion(userId),
    getLeadHiddenAt(userId),
    isCurrentUserAdmin(),
    getPendingRequestFor('lead', userId),
    getIsFavorite('lead', userId),
  ])

  const summary = summarizeActivity(timeline.events)
  const days = groupTimeline(timeline.events)
  const profilingRows = describeProfiling(profiling.definitions, profiling.states, answersFromLead(lead), lang)
  const questions = new Map(questionsOf(profiling.definitions).map((d) => [d.question_key, d]))

  return (
    <>
      <RecordVisit kind="lead" id={userId} label={lead.full_name || lead.email || t.unnamed} />
      <PageHeader
        icon={TrendingUp}
        navLabel={dictionaryFor(lang).shell.breadcrumb}
        title={lead.full_name || t.unnamedLead}
        breadcrumb={[{ label: t.detail.breadcrumb, href: '/leads' }]}
        actions={
          <>
            <FavoriteButton kind="lead" target={lead.user_id} initial={starred} />
            <span className="text-xs text-fg-tertiary">{lead.email ?? '—'}</span>
            {isAdmin ? (
              <HideLeadButton userId={lead.user_id} hidden={hiddenAt !== null} />
            ) : (
              !hiddenAt && (
                <RequestDeletionButton
                  entityType="lead"
                  entityId={lead.user_id}
                  alreadyPending={!!pendingRequest}
                />
              )
            )}
            {clientId ? (
              <Button asChild variant="outline" size="sm">
                <Link href={`/clients/${clientId}`}>
                  <BadgeCheck aria-hidden />
                  {t.viewClient}
                </Link>
              </Button>
            ) : (
              <Button asChild size="sm">
                <Link href={`/clients/new?fromLead=${lead.user_id}`}>
                  <UserPlus aria-hidden />
                  {t.convertToClient}
                </Link>
              </Button>
            )}
          </>
        }
      />
    <div className="space-y-6">
      {hiddenAt && (
        <div className="flex items-center gap-2 p-4 rounded-lg bg-amber-50 text-sm text-amber-800">
          <EyeOff className="size-3.5" aria-hidden />
          <span>
            {t.detail.hiddenSince(formatStamp(hiddenAt, lang))}
          </span>
        </div>
      )}
      {pendingRequest && (
        <PendingRequestBanner
          entityType="lead"
          requesterName={pendingRequest.requesterName}
          createdAt={pendingRequest.createdAt}
        />
      )}
      <LeadKpis summary={summary} />
      <LeadProfilingCard rows={profilingRows} />
      <LeadActivityChart daily={summary.daily} />

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 items-start">
        <div className="lg:col-span-2">
          <LeadTimeline
            days={days}
            shown={timeline.events.length}
            total={timeline.total}
            questions={questions}
          />
        </div>
        <LeadSummaryPanel lead={lead} weakSection={weakSection} />
      </div>
    </div>
    </>
  )
}
