import { BriefcaseBusiness } from 'lucide-react'
import { PageHeader } from '@/components/layout/PageHeader'
import { FavoriteButton } from '@/components/views/FavoriteButton'
import { getIsFavorite } from '@/actions/views'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { getJob, getJobNotifications } from '@/actions/jobs'
import JobEmailHistory from '@/components/jobs/JobEmailHistory'
import JobProgressBar from '@/components/jobs/JobProgressBar'
import JobStatusBadge from '@/components/jobs/JobStatusBadge'
import JobStepList from '@/components/jobs/JobStepList'
import { deriveProgress } from '@/lib/jobs/progress'
import { formatCurrency, formatDate } from '@/lib/utils'

export const dynamic = 'force-dynamic'

export default async function JobDetailPage({
  params,
}: {
  params: Promise<{ id: string }>
}) {
  const { id } = await params

  const [job, notifications, starred] = await Promise.all([getJob(id), getJobNotifications(id), getIsFavorite('job', id)])
  // A malformed id, a missing row and an RLS-hidden row are the same thing here.
  if (!job) notFound()

  const progress = deriveProgress(job.steps)

  return (
    <>
      <PageHeader
        icon={BriefcaseBusiness}
        title={job.description || 'Untitled job'}
        breadcrumb={[{ label: 'Jobs', href: '/jobs' }]}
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
          {job.deadline && ` · due ${formatDate(job.deadline)}`}
        </span>
      </div>

      <div className="bg-background rounded-lg p-6 border border-line">
        <JobProgressBar progress={progress} stepCount={job.steps.length} />
      </div>

      {job.notes && (
        <div className="bg-background rounded-lg p-6 border border-line">
          <p className="text-xs text-fg-tertiary mb-2">
            Job notes (staff only)
          </p>
          <p className="text-sm text-fg-secondary whitespace-pre-wrap">{job.notes}</p>
        </div>
      )}

      <div className="bg-background rounded-lg p-6 border border-line">
        <h3 className="text-sm font-medium text-fg mb-4 pb-3 border-b border-line">
          Steps
        </h3>
        {job.steps.length === 0 ? (
          <p className="text-sm text-fg-tertiary py-4 text-center">
            This job has no steps. It was created without a template, so its status is set by hand.
          </p>
        ) : (
          <JobStepList steps={job.steps} clientEmail={job.client?.email ?? null} />
        )}
      </div>

      <JobEmailHistory notifications={notifications} />
    </div>
    </>
  )
}
