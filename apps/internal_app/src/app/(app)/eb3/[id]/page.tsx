import Link from 'next/link'
import { notFound } from 'next/navigation'
import { Plane } from 'lucide-react'
import { getEb3Case, getLatestBulletin } from '@/actions/eb3'
import { isCurrentUserAdmin } from '@/lib/auth/is-admin'
import { PageHeader } from '@/components/layout/PageHeader'
import { FavoriteButton } from '@/components/views/FavoriteButton'
import { getIsFavorite } from '@/actions/views'
import { Eb3CaseMenu } from '@/components/eb3/Eb3CaseMenu'
import { Eb3StageChip } from '@/components/eb3/Eb3StageChip'
import { Eb3StageMenu } from '@/components/eb3/Eb3StageMenu'
import { Eb3Timeline } from '@/components/eb3/Eb3Timeline'
import { PdBadge } from '@/components/eb3/PdBadge'
import { Eb3Dependents } from '@/components/eb3/Eb3Dependents'
import { Eb3FamilyRequests } from '@/components/eb3/Eb3FamilyRequests'
import { getEb3Family } from '@/actions/eb3-family'
import { Eb3Messages } from '@/components/eb3/Eb3Messages'
import { getEb3Messages } from '@/actions/eb3-messages'
import { getReminderPanel } from '@/actions/document-reminders'
import { getEb3Documents } from '@/actions/eb3-documents'
import { Eb3Documents } from '@/components/eb3/Eb3Documents'
import { Eb3Milestones } from '@/components/eb3/Eb3Milestones'
import { Eb3FieldCard } from '@/components/eb3/Eb3FieldCard'
import { Eb3Payments } from '@/components/eb3/Eb3Payments'
import { CONSULAR_FIELDS, DATES_FIELDS, EMPLOYER_FIELDS, JOB_FIELDS, NVC_FIELDS, PERM_FIELDS, USCIS_FIELDS } from '@/lib/eb3/fields'
import { clientName } from '@/lib/eb3/list'
import { checkPriorityDate, describePd } from '@/lib/eb3/priority-date'
import { CATEGORY_LABELS, PATH_LABELS } from '@/lib/eb3/stages'
import { createClient } from '@/lib/supabase/server'
import { TasksPanel } from '@/components/tasks/TasksPanel'
import { listTasksFor } from '@/lib/tasks/tasks-db'
import { todayInTexas } from '@/lib/tasks/dates'
import { RecordVisit } from '@/components/search/RecordVisit'
import { personName } from '@/lib/search/format'
import { getLang, getT } from '@/i18n/server'

export const dynamic = 'force-dynamic'

export default async function Eb3CasePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const t = await getT()
  const lang = await getLang()
  const d = t.eb3.detail
  const [eb3, bulletin, isAdmin, starred, documents] = await Promise.all([
    getEb3Case(id),
    getLatestBulletin(),
    isCurrentUserAdmin(),
    getIsFavorite('eb3', id),
    getEb3Documents(id).catch((error: unknown) => {
      console.error('[eb3] documents failed', error)
      return { requests: [], categories: [] }
    }),
  ])
  // A malformed id, a missing row and an RLS-hidden row are the same thing here.
  if (!eb3) notFound()
  const [tasks, messages, reminder] = await Promise.all([
    listTasksFor(await createClient(), { kind: 'eb3', id: eb3.id }).catch((error: unknown) => {
      console.error('[eb3] tasks failed', error)
      return []
    }),
    getEb3Messages(eb3.id).catch((error: unknown) => {
      console.error('[eb3] messages failed', error)
      return []
    }),
    getReminderPanel('eb3', eb3.id),
  ])
  const today = todayInTexas(new Date())
  const family = await getEb3Family(eb3.id, eb3.client_id).catch((error: unknown) => {
    console.error('[eb3] family failed', error)
    return { principal: null, requests: [] }
  })

  const pd = checkPriorityDate({
    priorityDate: eb3.priority_date,
    path: eb3.path,
    category: eb3.visa_category,
    bulletin,
  })

  return (
    <>
      <RecordVisit kind="eb3" id={eb3.id} label={personName(eb3.client)} />
      <PageHeader
        icon={Plane}
        title={clientName(eb3.client)}
        breadcrumb={[{ label: t.nav.eb3, href: '/eb3' }]}
        navLabel={t.shell.breadcrumb}
        actions={
          <>
            <FavoriteButton kind="eb3" target={eb3.id} initial={starred} />
            <Eb3StageMenu caseId={eb3.id} path={eb3.path} stage={eb3.stage} />
            <Eb3CaseMenu caseId={eb3.id} path={eb3.path} stage={eb3.stage} isAdmin={isAdmin} />
          </>
        }
      />
      <div className="space-y-4">
        <div className="flex flex-wrap items-center gap-2 text-sm text-fg-secondary">
          <Eb3StageChip stage={eb3.stage} />
          <span>
            {t.statuses.eb3Path[eb3.path] ?? PATH_LABELS[eb3.path]} · {t.statuses.eb3Category[eb3.visa_category] ?? CATEGORY_LABELS[eb3.visa_category]}
          </span>
          {eb3.client && (
            <Link href={`/clients/${eb3.client.id}`} className="text-primary hover:underline">
              {d.clientProfile}
            </Link>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2 rounded-lg border border-line bg-background px-4 py-3 text-sm">
          <PdBadge result={pd} />
          <span className="text-fg-secondary">{describePd(pd, eb3.priority_date, lang)}</span>
        </div>

        <div className="grid gap-4 md:grid-cols-[minmax(0,1fr)_20rem]">
          <div className="space-y-4">
            <Eb3FieldCard
              caseId={eb3.id}
              group="dates"
              title={d.dates}
              note={d.clientVisible}
              fields={DATES_FIELDS}
              values={eb3}
            />
            <Eb3FieldCard
              caseId={eb3.id}
              group="employer"
              title={d.employer}
              note={d.clientVisible}
              fields={EMPLOYER_FIELDS}
              values={eb3}
            />
            <Eb3FieldCard
              caseId={eb3.id}
              group="job"
              title={d.job}
              note={d.clientVisible}
              fields={JOB_FIELDS}
              values={eb3}
            />
            <Eb3FieldCard caseId={eb3.id} group="perm" title={d.perm} note={d.clientVisible} fields={PERM_FIELDS} values={eb3} />
            <Eb3FieldCard caseId={eb3.id} group="uscis" title={d.uscis} note={d.clientVisible} fields={USCIS_FIELDS} values={eb3} />
            <Eb3FieldCard caseId={eb3.id} group="nvc" title={d.nvc} note={d.clientVisible} fields={NVC_FIELDS} values={eb3} />
            <Eb3FieldCard caseId={eb3.id} group="consular" title={d.consular} note={d.clientVisible} fields={CONSULAR_FIELDS} values={eb3} />
            <Eb3Milestones caseId={eb3.id} path={eb3.path} stage={eb3.stage} milestones={eb3.milestones} />
            <Eb3Documents
              caseId={eb3.id}
              principalName={clientName(eb3.client)}
              dependents={eb3.dependents}
              requests={documents.requests}
              categories={documents.categories}
              isAdmin={isAdmin}
              reminder={reminder}
            />
            <Eb3Dependents caseId={eb3.id} dependents={eb3.dependents} principal={family.principal} today={today} />
            <Eb3FamilyRequests caseId={eb3.id} requests={family.requests} isAdmin={isAdmin} />
            <Eb3Payments caseId={eb3.id} feeTotal={eb3.fee_total} payments={eb3.payments} isAdmin={isAdmin} />
          </div>
          <div className="space-y-4">
            <Eb3Messages threadId={eb3.id} clientName={clientName(eb3.client)} messages={messages} />
            <TasksPanel tasks={tasks} link={{ kind: 'eb3', id: eb3.id }} today={today} />
            <Eb3Timeline caseId={eb3.id} events={eb3.events} />
          </div>
        </div>
      </div>
    </>
  )
}
