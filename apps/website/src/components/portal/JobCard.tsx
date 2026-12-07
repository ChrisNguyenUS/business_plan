import Link from 'next/link';
import type { PortalCopy, PortalLocale } from '@/lib/portal/copy';
import { jobProgress } from '@/lib/portal/model';
import type { PortalJob } from '@/lib/portal/types';
import { jobTitle } from './PortalTodos';

export function JobCard({ record, copy, locale, unread = 0, docsDue = 0 }: { record: PortalJob; copy: PortalCopy; locale: PortalLocale; unread?: number; docsDue?: number }) {
  const { done, total } = jobProgress(record.steps);
  const pct = total ? Math.round((done / total) * 100) : 0;
  return (
    <article className="rounded-2xl border border-border bg-white p-5">
      <div className="flex items-start justify-between gap-3">
        <h3 className="font-semibold text-charcoal">{jobTitle(record, copy, locale)}</h3>
        <span className="rounded-full bg-teal-light px-2.5 py-0.5 text-xs font-medium text-primary">{copy.jobStatus[record.status]}</span>
      </div>
      {total > 0 && (
        <div className="mt-3">
          <div className="h-2 rounded-full bg-muted" aria-hidden><div className="h-2 rounded-full bg-primary" style={{ width: `${pct}%` }} /></div>
          <p className="mt-1 text-xs text-muted-foreground">{copy.progress(done, total)}</p>
        </div>
      )}
      <ol className="mt-3 space-y-2">
        {record.steps.map((s) => (
          <li key={s.id} className="text-sm">
            <span className="text-charcoal">{locale === 'vi' ? s.title_vi : s.title_en}</span>
            <span className="ml-2 text-xs text-muted-foreground">{copy.stepStatus[s.status]}</span>
            {s.client_note && <p className="whitespace-pre-line break-words text-xs text-muted-foreground">{s.client_note}</p>}
          </li>
        ))}
      </ol>
      <div className="mt-3 flex flex-wrap items-center gap-3">
        <Link href={`/${locale}/portal/services/${record.id}`} className="text-sm font-semibold text-primary">
          {copy.servicesPage.viewDetails}
        </Link>
        {unread > 0 && (
          <span className="rounded-full bg-red-600 px-2 py-0.5 text-xs font-semibold text-white">{copy.servicesPage.newMessages(unread)}</span>
        )}
        {docsDue > 0 && (
          <span className="rounded-full bg-amber-100 px-2 py-0.5 text-xs font-semibold text-amber-900">{copy.servicesPage.docsDue(docsDue)}</span>
        )}
      </div>
    </article>
  );
}
