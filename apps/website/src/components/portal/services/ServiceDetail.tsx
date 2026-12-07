import Link from 'next/link';
import type { PortalCopy, PortalLocale } from '@/lib/portal/copy';
import { clientTodos, formatDay, jobProgress } from '@/lib/portal/model';
import type { PortalJob, PortalStep } from '@/lib/portal/types';
import { jobTitle } from '../PortalTodos';
import { JobDocuments } from './JobDocuments';
import { Conversation } from '../messages/Conversation';

/** One service: progress, what waits on the client, and every visible step with Manna's explanation. */
export function ServiceDetail({ job, copy, locale, onRead, onDocsChanged }: { job: PortalJob; copy: PortalCopy; locale: PortalLocale; onRead: () => void; onDocsChanged: () => void }) {
  const text = copy.servicesPage;
  const steps = [...job.steps].sort((a, b) => a.position - b.position);
  const { done, total } = jobProgress(steps);
  const pct = total ? Math.round((done / total) * 100) : 0;
  const mine = new Set(clientTodos([job]).map((t) => t.step.id));
  const waiting = steps.find((s) => mine.has(s.id));
  const title = (s: PortalStep) => (locale === 'vi' ? s.title_vi : s.title_en);

  return (
    <div className="space-y-6">
      <Link href={`/${locale}/portal/services`} className="inline-block text-sm font-semibold text-primary">{text.back}</Link>
      <header className="rounded-2xl border border-border bg-white p-5">
        <div className="flex items-start justify-between gap-3">
          <h1 className="text-2xl font-bold text-charcoal">{jobTitle(job, copy, locale)}</h1>
          <span className="shrink-0 rounded-full bg-teal-light px-2.5 py-0.5 text-xs font-medium text-primary">{copy.jobStatus[job.status]}</span>
        </div>
        {total > 0 && (
          <div className="mt-3">
            <div className="h-2 rounded-full bg-muted" aria-hidden><div className="h-2 rounded-full bg-primary" style={{ width: `${pct}%` }} /></div>
            <p className="mt-1 text-xs text-muted-foreground">{copy.progress(done, total)}</p>
          </div>
        )}
      </header>
      {waiting && (
        <p className="rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm font-medium text-amber-900">{text.waitingOnYou(title(waiting))}</p>
      )}
      <section aria-label={text.stepsHeading} className="rounded-2xl border border-border bg-white p-5">
        <h2 className="text-lg font-semibold text-charcoal">{text.stepsHeading}</h2>
        {steps.length === 0 ? (
          <p className="mt-3 text-sm text-muted-foreground">{text.noSteps}</p>
        ) : (
          <ol className="mt-4 space-y-3">
            {steps.map((s, i) => {
              const description = locale === 'vi' ? s.description_vi : s.description_en;
              const doneOn = formatDay(s.completed_at, locale);
              const yours = mine.has(s.id);
              return (
                <li key={s.id} className={`flex gap-3 rounded-xl p-3 ${yours ? 'border border-amber-200 bg-amber-50' : ''}`}>
                  <span aria-hidden="true" className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-muted text-xs font-semibold text-charcoal">{i + 1}</span>
                  <div className="min-w-0 space-y-1">
                    <p className="flex flex-wrap items-center gap-2">
                      <span className="font-medium text-charcoal">{title(s)}</span>
                      {!yours && <span className="text-xs text-muted-foreground">{copy.stepStatus[s.status]}</span>}
                      {yours && <span className="rounded-full bg-amber-200 px-2 py-0.5 text-xs font-semibold text-amber-900">{text.yourStep}</span>}
                    </p>
                    {description && <p className="break-words text-sm text-muted-foreground">{description}</p>}
                    {doneOn && <p className="text-xs text-muted-foreground">{text.doneOn(doneOn)}</p>}
                    {s.client_note && (
                      <div className="rounded-lg bg-teal-light p-3 text-sm text-charcoal">
                        <p className="text-xs font-semibold text-primary">{text.noteFromManna}</p>
                        <p className="whitespace-pre-line break-words">{s.client_note}</p>
                      </div>
                    )}
                  </div>
                </li>
              );
            })}
          </ol>
        )}
      </section>
      <section aria-label={text.documentsHeading} className="rounded-2xl border border-border bg-white p-5">
        <h2 className="text-lg font-semibold text-charcoal">{text.documentsHeading}</h2>
        <div className="mt-4">
          <JobDocuments key={job.id} jobId={job.id} locale={locale} copy={copy} onChanged={onDocsChanged} />
        </div>
      </section>
      <section aria-label={text.messagesHeading} className="rounded-2xl border border-border bg-white p-5">
        <h2 className="text-lg font-semibold text-charcoal">{text.messagesHeading}</h2>
        <div className="mt-4">
          <Conversation key={job.id} threadId={job.id} kind="job" closed={false} locale={locale} text={copy.messages} onRead={onRead} />
        </div>
      </section>
    </div>
  );
}
