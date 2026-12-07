import type { PortalCopy, PortalLocale } from '@/lib/portal/copy';
import { clientTodos, isCaseDone, isJobDone } from '@/lib/portal/model';
import type { PortalData } from '@/lib/portal/types';
import { CaseCard } from '../CaseCard';
import { JobCard } from '../JobCard';
import { PortalTodos } from '../PortalTodos';

/** Non-EB-3 jobs and legacy cases, with the client's to-dos, so an EB-3 client keeps what PortalView shows. */
export function OtherServices({ data, copy, locale, jobUnread = {}, jobDocsDue = {} }: { data: PortalData; copy: PortalCopy; locale: PortalLocale; jobUnread?: Record<string, number>; jobDocsDue?: Record<string, number> }) {
  if (data.jobs.length === 0 && data.cases.length === 0) return null;
  const cards = [
    ...data.cases.map((c) => ({ key: `case-${c.id}`, done: isCaseDone(c), node: <CaseCard record={c} copy={copy} locale={locale} /> })),
    ...data.jobs.map((j) => ({ key: `job-${j.id}`, done: isJobDone(j), node: <JobCard record={j} copy={copy} locale={locale} unread={jobUnread[j.id]} docsDue={jobDocsDue[j.id]} /> })),
  ];
  const active = cards.filter((c) => !c.done);
  const finished = cards.filter((c) => c.done);
  return (
    <>
      <PortalTodos todos={clientTodos(data.jobs)} copy={copy} locale={locale} />
      <section aria-label={copy.services} className="space-y-4">
        {active.length > 0 && <h2 className="text-lg font-semibold text-charcoal">{copy.services}</h2>}
        {active.map((c) => <div key={c.key}>{c.node}</div>)}
        {finished.length > 0 && (
          <details className="rounded-2xl border border-border bg-white p-4">
            <summary className="cursor-pointer text-sm font-semibold text-charcoal">{copy.completed}</summary>
            <div className="mt-3 space-y-4">{finished.map((c) => <div key={c.key}>{c.node}</div>)}</div>
          </details>
        )}
      </section>
    </>
  );
}
