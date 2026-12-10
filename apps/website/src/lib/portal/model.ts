import type { PortalLocale } from './copy';
import { EB3_SHARED, EB3_US, EB3_VN, type Eb3Path, type Eb3Stage, type PortalCase, type PortalData, type PortalEb3, type PortalJob, type PortalStep } from './types';

/** The portal menu shows for EB-3 clients and for clients with at least one other service. */
export function hasPortalMenu(data: Pick<PortalData, 'eb3' | 'jobs'>): boolean {
  return data.eb3.length > 0 || data.jobs.length > 0;
}

const OPEN_FOR_CLIENT = new Set(['todo', 'in_progress', 'waiting_client']);

export function clientTodos(jobs: PortalJob[]): { job: PortalJob; step: PortalStep }[] {
  return jobs
    .filter((job) => job.status !== 'complete')
    .flatMap((job) => job.steps.filter((s) => s.owner === 'client' && OPEN_FOR_CLIENT.has(s.status)).map((step) => ({ job, step })));
}

export function jobProgress(steps: PortalStep[]): { done: number; total: number } {
  return { done: steps.filter((s) => s.status === 'done' || s.status === 'skipped').length, total: steps.length };
}

const EB3_DONE = new Set<Eb3Stage>(['green_card', 'visa_issued', 'entered_us', 'cancelled']);
export const isJobDone = (job: Pick<PortalJob, 'status'>) => job.status === 'complete';
export const isEb3Done = (eb3: Pick<PortalEb3, 'stage'>) => EB3_DONE.has(eb3.stage);
export const isCaseDone = (c: Pick<PortalCase, 'status'>) => c.status === 'approved' || c.status === 'denied';

/** The path's stages for the stepper: the reached stage is done and the next is current; on hold / cancelled have none. */
export function eb3Track(path: Eb3Path, stage: Eb3Stage): { stage: Eb3Stage; state: 'done' | 'current' | 'upcoming' }[] {
  const stages: Eb3Stage[] = [...EB3_SHARED, ...(path === 'vn_consular' ? EB3_VN : EB3_US)];
  const at = stages.indexOf(stage);
  return stages.map((s, i) => ({ stage: s, state: at === -1 ? 'upcoming' : i <= at ? 'done' : i === at + 1 ? 'current' : 'upcoming' }));
}

/** Dates as the client reads them; YYYY-MM-DD values stay on their calendar day. */
export function formatDay(value: string | null, locale: PortalLocale): string | null {
  if (!value) return null;
  const dateOnly = /^\d{4}-\d{2}-\d{2}$/.test(value);
  const d = new Date(dateOnly ? `${value}T00:00:00Z` : value);
  if (Number.isNaN(d.getTime())) return null;
  return new Intl.DateTimeFormat(locale === 'vi' ? 'vi-VN' : 'en-US', {
    timeZone: dateOnly ? 'UTC' : 'America/Chicago',
    ...(locale === 'vi' ? { day: '2-digit', month: '2-digit', year: 'numeric' } : { month: 'short', day: 'numeric', year: 'numeric' }),
  }).format(d);
}
