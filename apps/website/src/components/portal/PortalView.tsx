import Link from 'next/link';
import { PORTAL_COPY, type PortalLocale } from '@/lib/portal/copy';
import { clientTodos, isCaseDone, isEb3Done, isJobDone } from '@/lib/portal/model';
import { ownedServices, suggestServices } from '@/lib/portal/suggest';
import type { PortalData } from '@/lib/portal/types';
import { CaseCard } from './CaseCard';
import { Eb3Card } from './Eb3Card';
import { JobCard } from './JobCard';
import { PortalTodos } from './PortalTodos';
import { SuggestionsColumn } from './SuggestionsColumn';

export function PortalView({ data, locale, calendlyUrl, notice, error, onRetry, hasMenu = false, jobUnread = {}, jobDocsDue = {} }: {
  data: PortalData; locale: PortalLocale; calendlyUrl: string; notice: 'ambiguous' | null; error: boolean; onRetry: () => void; hasMenu?: boolean; jobUnread?: Record<string, number>; jobDocsDue?: Record<string, number>;
}) {
  const copy = PORTAL_COPY[locale];
  const cards = [
    ...data.cases.map((c) => ({ key: `case-${c.id}`, done: isCaseDone(c), node: <CaseCard record={c} copy={copy} locale={locale} /> })),
    ...data.eb3.map((e) => ({ key: `eb3-${e.id}`, done: isEb3Done(e), node: <Eb3Card record={e} copy={copy} locale={locale} /> })),
    ...data.jobs.map((j) => ({ key: `job-${j.id}`, done: isJobDone(j), node: <JobCard record={j} copy={copy} locale={locale} unread={jobUnread[j.id]} docsDue={jobDocsDue[j.id]} /> })),
  ];
  const active = cards.filter((c) => !c.done);
  const finished = cards.filter((c) => c.done);
  const name = data.clients[0]?.first_name;

  return (
    <div className={hasMenu ? undefined : 'mx-auto max-w-6xl px-4 py-12 sm:px-6 lg:px-8 lg:py-16'}>
      <h1 className="text-3xl font-bold text-charcoal">{copy.title}</h1>
      {name && <p className="mt-1 text-muted-foreground">{copy.hello(name)}</p>}
      {!hasMenu && <Link href={`/${locale}/portal/profile`} className="mt-2 inline-block text-sm font-semibold text-primary">{copy.profile.nav}</Link>}
      <div className="mt-8 grid gap-8 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <div className="min-w-0 space-y-6">
          {error ? (
            <div role="alert" className="rounded-2xl border border-red-100 bg-red-50 p-5 text-sm text-red-700">
              {copy.loadError}{' '}
              <button type="button" onClick={onRetry} className="font-semibold underline">{copy.retry}</button>
            </div>
          ) : (
            <>
              {notice === 'ambiguous' && <p className="rounded-xl bg-amber-50 p-4 text-sm text-amber-800">{copy.ambiguous}</p>}
              <PortalTodos todos={clientTodos(data.jobs)} copy={copy} locale={locale} />
              {cards.length === 0 ? (
                <div className="rounded-2xl border border-border bg-white p-6 text-center">
                  <p className="font-medium text-charcoal">{copy.empty}</p>
                  <p className="mt-1 text-sm text-muted-foreground">{copy.emptyHelp}</p>
                  <Link href={`/${locale}/contact`} className="mt-3 inline-block text-sm font-semibold text-primary">{copy.contact}</Link>
                </div>
              ) : (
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
              )}
            </>
          )}
        </div>
        <SuggestionsColumn services={suggestServices(error ? [] : ownedServices(data))} copy={copy} locale={locale} calendlyUrl={calendlyUrl} />
      </div>
    </div>
  );
}
