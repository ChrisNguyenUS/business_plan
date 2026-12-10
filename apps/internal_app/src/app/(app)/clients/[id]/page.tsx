import { ChevronRight, FolderOpen, Pencil, Plus, TrendingUp, TriangleAlert, Users } from 'lucide-react'
import { formatAddress } from '@/lib/clients/address'
import { PageHeader } from '@/components/layout/PageHeader'
import { FavoriteButton } from '@/components/views/FavoriteButton'
import { getIsFavorite } from '@/actions/views'
import { Button } from '@/components/ui/button'
import { Chip } from '@/components/ui/chip'
import { NewDocumentsChip } from '@/components/jobs/NewDocumentsChip'
import CaseStatusChip from '@/components/cases/CaseStatusChip'
import type { ChipTone } from '@/lib/ui/chip-tones'
import { createClient } from '@/lib/supabase/server'
import { getClient } from '@/actions/clients'
import { getEb3CasesForClient } from '@/actions/eb3'
import { Eb3StageChip } from '@/components/eb3/Eb3StageChip'
import { notFound } from 'next/navigation'
import Link from 'next/link'
import { getInitials } from '@/lib/utils'
import { getLang } from '@/i18n/server'
import { dictionaryFor } from '@/i18n/dictionaries'
import { formatDate, formatDateShort, formatTimeAgo, toAppDate } from '@/i18n/format'
import type { ServiceTag } from '@/types'
import { getJobsForClient } from '@/actions/jobs'
import JobProgressBar from '@/components/jobs/JobProgressBar'
import JobStatusBadge from '@/components/jobs/JobStatusBadge'
import { isCurrentUserAdmin } from '@/lib/auth/is-admin'
import { deriveProgress } from '@/lib/jobs/progress'
import DeleteClientButton from '@/components/clients/DeleteClientButton'
import RequestDeletionButton from '@/components/deletion/RequestDeletionButton'
import PendingRequestBanner from '@/components/deletion/PendingRequestBanner'
import { getPendingRequestFor } from '@/actions/deletion-requests'
import { TasksPanel } from '@/components/tasks/TasksPanel'
import { NotesPanel } from '@/components/notes/NotesPanel'
import { listTasksFor } from '@/lib/tasks/tasks-db'
import { listNotes } from '@/lib/notes/notes-db'
import { todayInTexas } from '@/lib/tasks/dates'
import { RecordVisit } from '@/components/search/RecordVisit'
import { personName } from '@/lib/search/format'
import { PortalAccess } from '@/components/clients/PortalAccess'
import { getPortalAccess } from '@/actions/portal'
import { clientPhoneNote } from '@/lib/clients/profile-fields'

export const dynamic = 'force-dynamic'

const SERVICE_TONES: Record<ServiceTag, ChipTone> = {
  immigration: 'teal',
  tax: 'amber',
  insurance: 'blue',
  ai: 'purple',
}

function InfoBlock({ label, value, hint }: { label: string; value?: string | null; hint?: string | null }) {
  return (
    <div className="bg-surface-secondary p-4 rounded-lg">
      <p className="text-xs text-fg-tertiary mb-1">{label}</p>
      <p className="text-sm font-medium text-fg">{value || '—'}</p>
      {hint && <p className="mt-1 text-xs text-fg-tertiary">{hint}</p>}
    </div>
  )
}

export default async function ClientProfilePage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>
  searchParams: Promise<{ already?: string }>
}) {
  const lang = await getLang()
  const t = dictionaryFor(lang)
  const d = t.clients.detail
  const { id } = await params
  const { already } = await searchParams
  const client = await getClient(id).catch(() => null)
  if (!client) notFound()

  const supabase = await createClient()

  // Fetch cases for this client
  const { data: cases } = await supabase
    .from('cases')
    .select(`
      id, status, case_type, created_at,
      case_forms(form_type)
    `)
    .or(`primary_client_id.eq.${id},secondary_client_id.eq.${id}`)
    .order('created_at', { ascending: false })
    .limit(5)

  // Jobs are admin-only in v1 (2026-04-16 roles plan): staff never see this section.
  const [isAdmin, pendingRequest, eb3Cases, starred, portal] = await Promise.all([
    isCurrentUserAdmin(),
    getPendingRequestFor('client', id),
    getEb3CasesForClient(id),
    getIsFavorite('client', id),
    client.email ? getPortalAccess(id) : Promise.resolve(null),
  ])
  const jobs = isAdmin ? await getJobsForClient(id) : []
  const [tasks, notes] = await Promise.all([
    listTasksFor(supabase, { kind: 'client', id }).catch((error: unknown) => {
      console.error('[client] tasks failed', error)
      return []
    }),
    listNotes(supabase, { kind: 'client', id }).catch((error: unknown) => {
      console.error('[client] notes failed', error)
      return []
    }),
  ])
  const today = todayInTexas(new Date())

  const addressStr = formatAddress(client.address)

  const initials = getInitials(client.first_name, client.last_name)
  const services = (client.services_used ?? []) as ServiceTag[]

  return (
    <>
      <RecordVisit kind="client" id={id} label={personName(client)} />
      <PageHeader
        icon={Users}
        title={`${client.first_name} ${client.last_name}`}
        breadcrumb={[{ label: t.nav.clients, href: '/clients' }]}
        navLabel={t.shell.breadcrumb}
        actions={<FavoriteButton kind="client" target={id} initial={starred} />}
      />
    <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_20rem]">
    <div className="min-w-0 max-w-4xl space-y-6">
      {already === '1' && (
        <div className="flex items-center gap-2 p-4 rounded-lg bg-amber-50 text-sm text-amber-800">
          <TriangleAlert className="size-3.5" aria-hidden />
          <span>{d.alreadyConverted}</span>
        </div>
      )}
      {pendingRequest && (
        <PendingRequestBanner
          entityType="client"
          requesterName={pendingRequest.requesterName}
          createdAt={pendingRequest.createdAt}
        />
      )}
      {eb3Cases.length > 0 && (
        <div className="rounded-lg border border-line bg-background px-4 py-3">
          <p className="mb-1.5 text-xs text-fg-tertiary">EB-3</p>
          <ul className="space-y-1">
            {eb3Cases.map((eb3) => (
              <li key={eb3.id}>
                <Link
                  href={`/eb3/${eb3.id}`}
                  className="inline-flex items-center gap-2 text-sm text-primary hover:underline"
                >
                  {d.eb3Case} <Eb3StageChip stage={eb3.stage} />
                </Link>
              </li>
            ))}
          </ul>
        </div>
      )}
      {portal && <PortalAccess clientId={id} status={portal} isAdmin={isAdmin} />}
      {/* Header */}
      <div className="flex items-start justify-between">
        <div className="flex items-center gap-5">
          <div
            className="size-12 rounded-lg flex items-center justify-center text-white text-lg font-semibold bg-brand"
          >
            {initials}
          </div>
          <div>
            <h2 className="text-lg font-semibold text-fg">
              {client.last_name}, {client.first_name}{' '}
              {client.middle_name ? client.middle_name : ''}
            </h2>
            {client.a_number && (
              <p className="text-sm text-fg-secondary font-mono mt-0.5">A# {client.a_number}</p>
            )}
            {client.source_lead_id && (
              <Link
                href={`/leads/${client.source_lead_id}`}
                className="inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline mt-1"
              >
                <TrendingUp className="size-3.5" aria-hidden />
                {d.sourceLead}
              </Link>
            )}
            <div className="flex flex-wrap gap-1.5 mt-2">
              {services.map((s) => (
                <Chip key={s} tone={SERVICE_TONES[s] ?? 'gray'}>
                  {t.clients.services[s] ?? s}
                </Chip>
              ))}
              {services.length === 0 && (
                <span className="text-[11px] text-fg-tertiary">{d.noServices}</span>
              )}
            </div>
          </div>
        </div>
        <div className="flex items-start gap-2">
          {isAdmin ? (
            <DeleteClientButton
              id={client.id}
              name={`${client.first_name} ${client.last_name}`}
            />
          ) : (
            <RequestDeletionButton
              entityType="client"
              entityId={client.id}
              alreadyPending={!!pendingRequest}
            />
          )}
          <Button asChild variant="outline" size="sm">
            <Link href={`/clients/${client.id}/edit`}>
              <Pencil aria-hidden />
              {d.edit}
            </Link>
          </Button>
          <Button asChild size="sm">
            <Link href={`/cases/new?clientId=${client.id}`}>
              <Plus aria-hidden />
              {d.newCase}
            </Link>
          </Button>
        </div>
      </div>

      {/* Personal Info */}
      <div
        className="bg-background rounded-lg p-6 border border-line"
      >
        <h3 className="text-sm font-medium text-fg mb-4 pb-3 border-b border-line">
          {d.personalInfo}
        </h3>
        <div className="grid grid-cols-2 md:grid-cols-3 gap-4">
          <InfoBlock label={d.dateOfBirth} value={client.date_of_birth ? formatDate(client.date_of_birth, lang) : ''} />
          <InfoBlock label={d.countryOfBirth} value={client.country_of_birth} />
          <InfoBlock label={d.maritalStatus} value={client.marital_status ? (t.clients.marital[client.marital_status] ?? client.marital_status) : null} />
          <InfoBlock label={d.phone} value={client.phone} hint={clientPhoneNote(client.phone_updated_by_client_at, lang)} />
          <InfoBlock label={d.email} value={client.email} />
          <InfoBlock label={d.portalLanguage} value={client.preferred_language === 'vi' || client.preferred_language === 'en' ? t.clients.languageOf[client.preferred_language] : null} />
          <InfoBlock label={d.address} value={addressStr} />
          <InfoBlock label={d.aNumber} value={client.a_number ? `A# ${client.a_number}` : null} />
          <InfoBlock label={d.ssn} value={client.ssn ? '•••-••-••••' : null} />
        </div>
      </div>

      {/* Case History */}
      <div
        className="bg-background rounded-lg p-6 border border-line"
      >
        <div className="flex justify-between items-center mb-4 pb-3 border-b border-line">
          <h3 className="text-sm font-medium text-fg">{d.caseHistory}</h3>
          <Link
            href={`/cases/new?clientId=${client.id}`}
            className="text-xs font-medium flex items-center gap-1 text-primary hover:underline"
          >
            <Plus className="size-3.5" aria-hidden />
            {d.newCase}
          </Link>
        </div>

        {!cases || cases.length === 0 ? (
          <p className="text-sm text-fg-tertiary py-4 text-center">{d.noCases}</p>
        ) : (
          <div className="space-y-3">
            {cases.map((c: any) => {
              const firstForm = c.case_forms?.[0]
              return (
                <Link
                  key={c.id}
                  href={`/cases/${c.id}`}
                  className="flex items-center justify-between p-4 rounded-lg hover:bg-surface-secondary transition-colors group"
                >
                  <div className="flex items-center gap-3">
                    <div
                      className="w-9 h-9 rounded-lg flex items-center justify-center shrink-0 bg-brand-soft"
                    >
                      <FolderOpen className="size-4 text-brand" aria-hidden />
                    </div>
                    <div>
                      <p className="text-sm font-semibold text-fg">
                        {d.caseTitle(t.clients.services[c.case_type] ?? c.case_type)}
                        {firstForm && ` · ${firstForm.form_type.toUpperCase()}`}
                      </p>
                      <p className="text-[11px] text-fg-tertiary">
                        #{c.id.slice(0, 8).toUpperCase()} ·{' '}
                        {formatDateShort(toAppDate(c.created_at), lang)}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-3">
                    <CaseStatusChip status={c.status} />
                    <ChevronRight className="size-3.5 text-fg-light group-hover:text-fg-secondary transition-colors" aria-hidden />
                  </div>
                </Link>
              )
            })}
          </div>
        )}
      </div>

      {/* Business services (admin only) */}
      {isAdmin && (
        <div
          className="bg-background rounded-lg p-6 border border-line"
        >
          <div className="flex justify-between items-center mb-4 pb-3 border-b border-line">
            <h3 className="text-sm font-medium text-fg">{d.businessServices}</h3>
            <Link
              href={`/jobs/new?client_id=${client.id}`}
              className="text-xs font-medium flex items-center gap-1 text-primary hover:underline"
            >
              <Plus className="size-3.5" aria-hidden />
              {d.newJob}
            </Link>
          </div>

          {jobs.length === 0 ? (
            <p className="text-sm text-fg-tertiary py-4 text-center">{d.noJobs}</p>
          ) : (
            <div className="space-y-3">
              {jobs.map((job) => (
                <Link
                  key={job.id}
                  href={`/jobs/${job.id}`}
                  prefetch={false}
                  className="flex items-center justify-between gap-4 p-4 rounded-lg hover:bg-surface-secondary transition-colors"
                >
                  <div className="min-w-0">
                    <p className="flex items-center gap-2 text-sm font-semibold text-fg">
                      <span className="truncate">{job.description || d.untitledJob}</span>
                      <NewDocumentsChip documents={job.documents} />
                    </p>
                    <p className="text-[11px] text-fg-tertiary">{d.updated(formatTimeAgo(job.updated_at, lang))}</p>
                  </div>
                  <div className="flex items-center gap-4 shrink-0">
                    <JobProgressBar
                      progress={deriveProgress(job.steps)}
                      stepCount={job.steps.length}
                    />
                    <JobStatusBadge status={job.status} />
                  </div>
                </Link>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
      <aside className="space-y-4">
        <TasksPanel tasks={tasks} link={{ kind: 'client', id }} today={today} />
        <NotesPanel record={{ kind: 'client', id }} notes={notes} legacy={client.notes ?? null} isAdmin={isAdmin} />
      </aside>
    </div>
    </>
  )
}
