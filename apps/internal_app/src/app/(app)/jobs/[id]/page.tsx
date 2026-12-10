import { BriefcaseBusiness } from 'lucide-react'
import { PageHeader } from '@/components/layout/PageHeader'
import { FavoriteButton } from '@/components/views/FavoriteButton'
import { getIsFavorite } from '@/actions/views'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { getJob, getJobNotifications } from '@/actions/jobs'
import { Eb3Messages } from '@/components/eb3/Eb3Messages'
import { getJobMessages } from '@/actions/eb3-messages'
import { getReminderPanel } from '@/actions/document-reminders'
import { getJobDocuments } from '@/actions/job-documents'
import { JobDocuments } from '@/components/jobs/JobDocuments'
import JobEmailHistory from '@/components/jobs/JobEmailHistory'
import JobProgressBar from '@/components/jobs/JobProgressBar'
import JobStatusBadge from '@/components/jobs/JobStatusBadge'
import JobStepList from '@/components/jobs/JobStepList'
import { deriveProgress } from '@/lib/jobs/progress'
import { formatCurrency } from '@/lib/utils'
import { getLang } from '@/i18n/server'
import { dictionaryFor } from '@/i18n/dictionaries'
import { formatDate } from '@/i18n/format'

export const dynamic = 'force-dynamic'

export default async function JobDetailPage({
  params,
}: {
  params: Promise<{ id: string }>
}) {
  const { id } = await params
  const lang = await getLang()
  const t = dictionaryFor(lang)
  const d = t.jobs.detail

  const [job, notifications, starred, messages, documents, reminder] = await Promise.all([
    getJob(id),
    getJobNotifications(id),
    getIsFavorite('job', id),
    getJobMessages(id).catch((error: unknown) => {
      console.error('[jobs] messages failed', error)
      return null
    }),
    getJobDocuments(id).catch((error: unknown) => {
      console.error('[jobs] documents failed', error)
      return null
    }),
    getReminderPanel('job', id),
  ])
  // A malformed id, a missing row and an RLS-hidden row are the same thing here.
  if (!job) notFound()

  const progress = deriveProgress(job.steps)

  return (
    <>
      <PageHeader
        icon={BriefcaseBusiness}
        title={job.description || t.jobs.untitled}
        breadcrumb={[{ label: t.nav.jobs, href: '/jobs' }]}
        navLabel={t.shell.breadcrumb}
        actions={<FavoriteButton kind="job" target={id} initial={starred} />}
      />
    <div className="space-y-6 max-w-4xl">
      <div className="flex flex-wrap items-center gap-2 text-sm text-fg-secondary">
        <JobStatusBadge status={job.status} />
        <span>
          {job.client ? (
            <Link href={`/clients/${job.client.id}`} className="text-primary hover:underline">
              {job.client.last_name}, {job.client.first_name}
            </Link>
          ) : (
            '—'
          )}
          {' · '}
          {formatCurrency(job.fee)}
          {job.deadline && d.due(formatDate(job.deadline, lang))}
        </span>
      </div>

      <div className="bg-background rounded-lg p-6 border border-line">
        <JobProgressBar progress={progress} stepCount={job.steps.length} />
      </div>

      {job.notes && (
        <div className="bg-background rounded-lg p-6 border border-line">
          <p className="text-xs text-fg-tertiary mb-2">
            {d.notes}
          </p>
          <p className="text-sm text-fg-secondary whitespace-pre-wrap">{job.notes}</p>
        </div>
      )}

      <div className="bg-background rounded-lg p-6 border border-line">
        <h3 className="text-sm font-medium text-fg mb-4 pb-3 border-b border-line">
          {d.steps}
        </h3>
        {job.steps.length === 0 ? (
          <p className="text-sm text-fg-tertiary py-4 text-center">
            {d.noSteps}
          </p>
        ) : (
          <JobStepList steps={job.steps} clientEmail={job.client?.email ?? null} />
        )}
      </div>

      {documents === null ? (
        <p role="alert" className="text-sm text-red-600">{d.documentsFailed}</p>
      ) : (
        <JobDocuments jobId={id} requests={documents} reminder={reminder} />
      )}
      {messages === null ? (
        <p role="alert" className="text-sm text-red-600">{d.messagesFailed}</p>
      ) : (
        <Eb3Messages
          threadId={id}
          kind="job"
          clientName={job.client ? `${job.client.last_name}, ${job.client.first_name}` : d.clientFallback}
          messages={messages}
        />
      )}

      <JobEmailHistory notifications={notifications} />
    </div>
    </>
  )
}
