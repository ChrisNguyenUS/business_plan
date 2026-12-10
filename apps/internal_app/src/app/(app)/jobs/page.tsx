import Link from 'next/link'
import { BriefcaseBusiness, CalendarClock, CircleDot, DollarSign, ListChecks, Plus, User } from 'lucide-react'
import { getJobs } from '@/actions/jobs'
import { getSavedViewState } from '@/actions/views'
import { normalizeQuery } from '@/lib/views/query'
import { csvDate } from '@/lib/bulk/csv'
import type { BulkConfig, BulkRow } from '@/lib/bulk/types'
import { BulkTable } from '@/components/bulk/BulkTable'
import JobProgressBar from '@/components/jobs/JobProgressBar'
import JobStatusBadge from '@/components/jobs/JobStatusBadge'
import {
  JOB_SERVICE_TYPES,
  SERVICE_LABELS,
  buildJobsHref,
  parseJobFilters,
  type JobFilters,
} from '@/lib/jobs/filters'
import { deriveProgress } from '@/lib/jobs/progress'
import { formatCurrency } from '@/lib/utils'
import { getLang } from '@/i18n/server'
import { dictionaryFor, type Dictionary } from '@/i18n/dictionaries'
import { formatDate } from '@/i18n/format'
import { PageHeader } from '@/components/layout/PageHeader'
import { ViewBar } from '@/components/ui/view-bar'
import { DataCell, DataRow, DataSelectCell, DataTable, type DataColumn } from '@/components/ui/data-table'
import { MutedText } from '@/components/ui/cells'
import { Chip } from '@/components/ui/chip'
import { NewDocumentsChip } from '@/components/jobs/NewDocumentsChip'
import { EmptyState } from '@/components/ui/empty-state'
import { Button } from '@/components/ui/button'

export const dynamic = 'force-dynamic'

function statusViews(l: Dictionary['jobs']['list']): Array<{ label: string; value: JobFilters['status'] }> {
  return [
    { label: l.allJobs, value: undefined },
    { label: l.open, value: 'open' },
    { label: l.inProgress, value: 'in_progress' },
    { label: l.complete, value: 'complete' },
  ]
}

function columns(c: Dictionary['jobs']['list']['columns']): DataColumn[] {
  return [
    { key: 'client', label: c.client, icon: User, className: 'w-56' },
    { key: 'job', label: c.job, icon: BriefcaseBusiness },
    { key: 'progress', label: c.progress, icon: ListChecks, className: 'w-56' },
    { key: 'fee', label: c.fee, icon: DollarSign },
    { key: 'status', label: c.status, icon: CircleDot },
    { key: 'deadline', label: c.deadline, icon: CalendarClock },
  ]
}

export default async function JobsPage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string | string[]; service?: string | string[] }>
}) {
  const raw = await searchParams
  const lang = await getLang()
  const t = dictionaryFor(lang)
  const l = t.jobs.list
  const serviceLabel = (type: keyof typeof SERVICE_LABELS) => t.jobs.services[type] ?? SERVICE_LABELS[type]
  const serviceOptions: Array<{ label: string; value: JobFilters['service'] }> = [
    { label: l.allServices, value: undefined },
    ...JOB_SERVICE_TYPES.map((value) => ({ label: serviceLabel(value), value })),
  ]
  const filters = parseJobFilters(raw)
  const hasFilters = Boolean(filters.status || filters.service)
  const [jobs, saved] = await Promise.all([getJobs(filters), getSavedViewState('jobs', raw)])
  const jobClient = (job: (typeof jobs)[number]) =>
    job.client ? `${job.client.last_name}, ${job.client.first_name}` : ''
  const bulkRows: BulkRow[] = jobs.map((job) => ({
    id: job.id,
    label: job.description || t.jobs.untitled,
    csv: [
      jobClient(job),
      job.description,
      serviceLabel(job.service_type),
      String(job.fee),
      job.status,
      csvDate(job.deadline),
      job.id,
    ],
  }))
  const bulk: BulkConfig = {
    page: 'jobs',
    noun: l.noun,
    csvColumns: l.csv,
  }

  return (
    <>
      <PageHeader
        flush
        icon={BriefcaseBusiness}
        title={t.nav.jobs}
        navLabel={t.shell.breadcrumb}
        actions={
          <Button asChild size="sm">
            <Link href="/jobs/new">
              <Plus aria-hidden />
              {l.newJob}
            </Link>
          </Button>
        }
      />
      <div className="-mx-6 -mb-6">
        <ViewBar
          views={statusViews(l).map((view) => ({
            label: view.label,
            href: buildJobsHref({ ...filters, status: view.value }),
            active: filters.status === view.value,
          }))}
          count={jobs.length}
          saved={saved}
          filters={[
            {
              label: l.service,
              options: serviceOptions.map((option) => ({
                label: option.label,
                href: buildJobsHref({ ...filters, service: option.value }),
                active: filters.service === option.value,
              })),
            },
          ]}
        />
        {jobs.length === 0 ? (
          <EmptyState
            icon={BriefcaseBusiness}
            title={hasFilters ? l.emptyFiltered : l.emptyNone}
            action={hasFilters ? { label: l.clearFilters, href: '/jobs' } : { label: l.newJob, href: '/jobs/new' }}
          />
        ) : (
          <BulkTable key={normalizeQuery('jobs', raw)} rows={bulkRows} config={bulk}>
          <DataTable selectable columns={columns(l.columns)} footer={l.count(jobs.length)}>
            {jobs.map((job) => (
              <DataRow key={job.id}>
                <DataSelectCell id={job.id} label={job.description || t.jobs.untitled} />
                <DataCell className="font-medium">
                  {job.client ? `${job.client.last_name}, ${job.client.first_name}` : <MutedText>—</MutedText>}
                </DataCell>
                <DataCell>
                  <span className="flex items-center gap-2">
                    <Link href={`/jobs/${job.id}`} prefetch={false} className="truncate font-medium hover:underline">
                      {job.description || t.jobs.untitled}
                    </Link>
                    <Chip>{serviceLabel(job.service_type)}</Chip>
                    <NewDocumentsChip documents={job.documents} />
                  </span>
                </DataCell>
                <DataCell>
                  <JobProgressBar progress={deriveProgress(job.steps)} stepCount={job.steps.length} />
                </DataCell>
                <DataCell className="tabular-nums">{formatCurrency(job.fee)}</DataCell>
                <DataCell>
                  <JobStatusBadge status={job.status} />
                </DataCell>
                <DataCell className="text-fg-secondary">{job.deadline ? formatDate(job.deadline, lang) : <MutedText>—</MutedText>}</DataCell>
              </DataRow>
            ))}
          </DataTable>
          </BulkTable>
        )}
      </div>
    </>
  )
}
