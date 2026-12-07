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
import { formatCurrency, formatDate } from '@/lib/utils'
import { PageHeader } from '@/components/layout/PageHeader'
import { ViewBar } from '@/components/ui/view-bar'
import { DataCell, DataRow, DataSelectCell, DataTable, type DataColumn } from '@/components/ui/data-table'
import { MutedText } from '@/components/ui/cells'
import { Chip } from '@/components/ui/chip'
import { NewDocumentsChip } from '@/components/jobs/NewDocumentsChip'
import { EmptyState } from '@/components/ui/empty-state'
import { Button } from '@/components/ui/button'

export const dynamic = 'force-dynamic'

const STATUS_VIEWS: Array<{ label: string; value: JobFilters['status'] }> = [
  { label: 'All jobs', value: undefined },
  { label: 'Open', value: 'open' },
  { label: 'In progress', value: 'in_progress' },
  { label: 'Complete', value: 'complete' },
]

const SERVICE_OPTIONS: Array<{ label: string; value: JobFilters['service'] }> = [
  { label: 'All services', value: undefined },
  ...JOB_SERVICE_TYPES.map((value) => ({ label: SERVICE_LABELS[value], value })),
]

const COLUMNS: DataColumn[] = [
  { key: 'client', label: 'Client', icon: User, className: 'w-56' },
  { key: 'job', label: 'Job', icon: BriefcaseBusiness },
  { key: 'progress', label: 'Progress', icon: ListChecks, className: 'w-56' },
  { key: 'fee', label: 'Fee', icon: DollarSign },
  { key: 'status', label: 'Status', icon: CircleDot },
  { key: 'deadline', label: 'Deadline', icon: CalendarClock },
]

export default async function JobsPage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string | string[]; service?: string | string[] }>
}) {
  const raw = await searchParams
  const filters = parseJobFilters(raw)
  const hasFilters = Boolean(filters.status || filters.service)
  const [jobs, saved] = await Promise.all([getJobs(filters), getSavedViewState('jobs', raw)])
  const jobClient = (job: (typeof jobs)[number]) =>
    job.client ? `${job.client.last_name}, ${job.client.first_name}` : ''
  const bulkRows: BulkRow[] = jobs.map((job) => ({
    id: job.id,
    label: job.description || 'Untitled job',
    csv: [
      jobClient(job),
      job.description,
      SERVICE_LABELS[job.service_type],
      String(job.fee),
      job.status,
      csvDate(job.deadline),
      job.id,
    ],
  }))
  const bulk: BulkConfig = {
    page: 'jobs',
    noun: ['job', 'jobs'],
    csvColumns: ['Client', 'Description', 'Service', 'Fee', 'Status', 'Deadline', 'ID'],
  }

  return (
    <>
      <PageHeader
        flush
        icon={BriefcaseBusiness}
        title="Jobs"
        actions={
          <Button asChild size="sm">
            <Link href="/jobs/new">
              <Plus aria-hidden />
              New Job
            </Link>
          </Button>
        }
      />
      <div className="-mx-6 -mb-6">
        <ViewBar
          views={STATUS_VIEWS.map((view) => ({
            label: view.label,
            href: buildJobsHref({ ...filters, status: view.value }),
            active: filters.status === view.value,
          }))}
          count={jobs.length}
          saved={saved}
          filters={[
            {
              label: 'Service',
              options: SERVICE_OPTIONS.map((option) => ({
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
            title={hasFilters ? 'No jobs match these filters.' : 'No jobs yet'}
            action={hasFilters ? { label: 'Clear filters', href: '/jobs' } : { label: 'New Job', href: '/jobs/new' }}
          />
        ) : (
          <BulkTable key={normalizeQuery('jobs', raw)} rows={bulkRows} config={bulk}>
          <DataTable selectable columns={COLUMNS} footer={`${jobs.length} job${jobs.length !== 1 ? 's' : ''}`}>
            {jobs.map((job) => (
              <DataRow key={job.id}>
                <DataSelectCell id={job.id} label={job.description || 'Untitled job'} />
                <DataCell className="font-medium">
                  {job.client ? `${job.client.last_name}, ${job.client.first_name}` : <MutedText>—</MutedText>}
                </DataCell>
                <DataCell>
                  <span className="flex items-center gap-2">
                    <Link href={`/jobs/${job.id}`} prefetch={false} className="truncate font-medium hover:underline">
                      {job.description || 'Untitled job'}
                    </Link>
                    <Chip>{SERVICE_LABELS[job.service_type]}</Chip>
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
                <DataCell className="text-fg-secondary">{formatDate(job.deadline) || <MutedText>—</MutedText>}</DataCell>
              </DataRow>
            ))}
          </DataTable>
          </BulkTable>
        )}
      </div>
    </>
  )
}
