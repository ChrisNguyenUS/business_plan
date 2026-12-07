import type { PortalCopy, PortalLocale } from '@/lib/portal/copy';
import { isJobDone } from '@/lib/portal/model';
import type { PortalJob } from '@/lib/portal/types';
import { JobCard } from '../JobCard';

/** Every non-EB-3 service of the client: active first, finished ones folded away. */
export function ServicesList({ jobs, copy, locale, unread = {}, docsDue = {} }: { jobs: PortalJob[]; copy: PortalCopy; locale: PortalLocale; unread?: Record<string, number>; docsDue?: Record<string, number> }) {
  const text = copy.servicesPage;
  const active = jobs.filter((j) => !isJobDone(j));
  const finished = jobs.filter((j) => isJobDone(j));
  return (
    <div className="space-y-6">
      <h1 className="text-3xl font-bold text-charcoal">{text.title}</h1>
      {jobs.length === 0 ? (
        <p className="rounded-2xl border border-dashed border-border p-6 text-sm text-muted-foreground">{text.empty}</p>
      ) : (
        <div className="space-y-4">
          {active.map((j) => <JobCard key={j.id} record={j} copy={copy} locale={locale} unread={unread[j.id]} docsDue={docsDue[j.id]} />)}
          {finished.length > 0 && (
            <details className="rounded-2xl border border-border bg-white p-4">
              <summary className="cursor-pointer text-sm font-semibold text-charcoal">{copy.completed}</summary>
              <div className="mt-3 space-y-4">{finished.map((j) => <JobCard key={j.id} record={j} copy={copy} locale={locale} unread={unread[j.id]} docsDue={docsDue[j.id]} />)}</div>
            </details>
          )}
        </div>
      )}
    </div>
  );
}
