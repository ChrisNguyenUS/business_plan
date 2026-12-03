// Body of /[locale]/dol-processing-times (spec 2026-12-02 §8). Same visual language as Visa Bulletin.
import Link from 'next/link';
import { ArrowRight, Briefcase, MessageCircle } from 'lucide-react';
import type { Locale } from '@/lib/i18n/config';
import { changeSentences, DOL_COPY } from '@/lib/dol-times/copy';
import { diffSnapshots } from '@/lib/dol-times/diff';
import { permRangeDays } from '@/lib/dol-times/estimate';
import { addMonthsYm, dateLabel, daysToMonths, monthLabel, ymOf } from '@/lib/dol-times/format';
import type { DolView } from '@/lib/dol-times/public';
import { PWD_QUEUES, type PwdQueue, type Ym } from '@/lib/dol-times/types';
import BacklogChart from './BacklogChart';
import CaseStatusGuide from './CaseStatusGuide';
import DolEstimator from './DolEstimator';
import TrackedLink from './TrackedLink';
import TrendChart from './TrendChart';

const DOL_TIMES_URL = 'https://flag.dol.gov/processingtimes';
const MESSENGER = 'https://m.me/mannaonesolution?ref=dol-times';
const cap = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);

export default function DolTimesPage({ locale, view, jsonLd }: { locale: Locale; view: DolView; jsonLd?: string }) {
  const c = DOL_COPY[locale];
  const s = view.latest;
  const { min, max } = permRangeDays(s);
  const permPwd = s.pwdQueues.find((q) => q.queue === 'PERM');
  const changes = view.previous ? changeSentences(diffSnapshots(view.previous, s), locale) : [];
  const month = (ym: Ym | null) => (ym ? monthLabel(ym, locale) : null);
  const reviewRows = (rec: Partial<Record<PwdQueue, Ym>>) => PWD_QUEUES.filter((q) => rec[q]).map((q) => `${q}: ${month(rec[q]!)}`).join(' · ');

  return (
    <div className="pb-24 pt-10 lg:pt-14">
      {jsonLd && <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLd }} />}
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        {/* Same two-line title as Visa Bulletin: the tool, then the month of DOL's update. */}
        <header className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_minmax(0,28rem)] xl:items-end xl:gap-16">
          <h1 className="text-[2.25rem] font-bold leading-[1.05] tracking-[-0.03em] text-charcoal [text-wrap:balance] sm:text-5xl lg:text-6xl">
            <span className="block">{c.title}</span>
            <span className="block text-muted-foreground/80">{cap(monthLabel(addMonthsYm(ymOf(s.permAsOf), 1), locale))}</span>
          </h1>
          <p className="text-lg leading-relaxed text-charcoal max-w-2xl [text-wrap:pretty] xl:pb-1">{c.lead}</p>
        </header>

        {/* Two figures with one structure: label, value at the same size, a short note. */}
        <div className="mt-10 grid gap-4 sm:grid-cols-2">
          <div className="rounded-2xl bg-teal-light px-5 py-5 sm:px-7 sm:py-6">
            <p className="text-sm font-semibold text-primary">{c.heroPermLabel}</p>
            <p className="mt-1 text-3xl font-bold tracking-tight text-charcoal sm:text-4xl">{c.heroPerm(daysToMonths(min), daysToMonths(max))}</p>
            <p className="mt-2 text-sm tabular-nums text-muted-foreground">{c.heroAverages(s.permDays.d30, s.permDays.d90, s.permDays.d180)}</p>
          </div>
          <div className="rounded-2xl bg-surface px-5 py-5 sm:px-7 sm:py-6">
            <p className="text-sm font-semibold text-muted-foreground">{c.heroPwdLabel}</p>
            <p className="mt-1 text-3xl font-bold tracking-tight text-charcoal sm:text-4xl">
              {permPwd?.oews ? cap(month(permPwd.oews)!) : c.pwdNotPublished}
            </p>
            {permPwd?.oews && <p className="mt-2 text-sm text-muted-foreground">{c.heroPwdNote}</p>}
          </div>
        </div>

        <p className="mt-4 text-sm text-muted-foreground">
          {c.asOf} {dateLabel(s.permAsOf, locale)}
          <span className="mx-2" aria-hidden>·</span>
          {c.source}:{' '}
          <a href={DOL_TIMES_URL} target="_blank" rel="noopener" className="text-primary hover:underline">{c.sourceName}</a>
        </p>

        <DolEstimator locale={locale} snapshot={s} />

        {changes.length > 0 && (
          <section aria-labelledby="dol-changes" className="mt-16">
            <h2 id="dol-changes" className="text-2xl font-bold tracking-tight text-charcoal sm:text-3xl">{c.changesTitle}</h2>
            <ul className="mt-4 space-y-2">{changes.map((t) => <li key={t} className="text-charcoal">{t}</li>)}</ul>
          </section>
        )}

        <section aria-labelledby="dol-pwd" className="mt-16">
          <h2 id="dol-pwd" className="text-2xl font-bold tracking-tight text-charcoal sm:text-3xl">{c.pwdTitle}</h2>
          <div className="mt-5 overflow-x-auto rounded-2xl border border-border">
            <table className="w-full text-left text-sm sm:text-base">
              <thead className="bg-surface text-sm text-muted-foreground">
                <tr>
                  <th scope="col" className="px-3 py-3 font-semibold sm:px-4">{c.pwdQueue}</th>
                  <th scope="col" className="px-3 py-3 font-semibold sm:px-4">{c.pwdOews}</th>
                  <th scope="col" className="px-3 py-3 font-semibold sm:px-4">{c.pwdNonOews}</th>
                </tr>
              </thead>
              <tbody>
                {s.pwdQueues.map((q) => (
                  <tr key={q.queue} className={`border-t border-border ${q.queue === 'PERM' ? 'bg-teal-light/60 font-semibold' : ''}`}>
                    <th scope="row" className="px-3 py-3 text-charcoal sm:px-4">{q.queue}</th>
                    {[q.oews, q.nonOews].map((v, i) => (
                      <td key={i} className="px-3 py-3 tabular-nums text-charcoal sm:px-4">
                        {v ? month(v) : <span title={c.pwdNotPublished} className="text-muted-foreground">—</span>}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {(reviewRows(s.pwdReviews.redeterminations) || reviewRows(s.pwdReviews.centerDirector)) && (
            <details className="group mt-4 border-b border-border/70 pb-3">
              <summary className="flex cursor-pointer list-none items-center justify-between gap-4 font-semibold text-charcoal">
                {c.reviewsTitle}
                <span className="text-2xl font-light text-muted-foreground transition-transform group-open:rotate-45" aria-hidden>+</span>
              </summary>
              <dl className="mt-3 grid gap-2 text-sm">
                <div><dt className="font-medium text-charcoal">{c.redeterminations}</dt><dd className="text-muted-foreground">{reviewRows(s.pwdReviews.redeterminations) || '—'}</dd></div>
                <div><dt className="font-medium text-charcoal">{c.centerDirector}</dt><dd className="text-muted-foreground">{reviewRows(s.pwdReviews.centerDirector) || '—'}</dd></div>
              </dl>
            </details>
          )}

          <BacklogChart rows={s.pwdBacklog.PERM ?? []} locale={locale} title={c.backlogTitle} unit={c.backlogUnit} />
          <TrendChart history={view.history} locale={locale} title={c.trendTitle} legend={c.trendLegend} />
        </section>

        <CaseStatusGuide locale={locale} />

        <section aria-labelledby="dol-faq" className="mt-20 grid gap-8 lg:grid-cols-[1fr_2fr]">
          <h2 id="dol-faq" className="text-2xl font-bold tracking-tight text-charcoal sm:text-3xl">{c.faqTitle}</h2>
          <div>
            {c.faq.map((f) => (
              <details key={f.q} className="group border-b border-border/70 py-4">
                <summary className="flex cursor-pointer list-none items-center justify-between gap-4 text-lg font-semibold text-charcoal">
                  {f.q}
                  <span className="text-2xl font-light text-muted-foreground transition-transform group-open:rotate-45" aria-hidden>+</span>
                </summary>
                <p className="mt-3 leading-relaxed text-charcoal">{f.a}</p>
              </details>
            ))}
            <p className="mt-4 text-sm">
              <Link href={`/${locale}/visa-bulletin`} className="font-semibold text-primary hover:underline">Visa Bulletin →</Link>
            </p>
          </div>
        </section>

        <section aria-labelledby="dol-cta" className="mt-20 rounded-3xl border border-primary/20 bg-teal-light px-6 py-8 sm:px-10 sm:py-10">
          <span className="mb-4 flex h-12 w-12 items-center justify-center rounded-xl bg-white text-primary shadow-sm">
            <Briefcase className="h-6 w-6" aria-hidden />
          </span>
          <h2 id="dol-cta" className="max-w-2xl text-2xl font-bold tracking-tight text-charcoal sm:text-3xl">{c.ctaTitle}</h2>
          <p className="mt-2 max-w-2xl leading-relaxed text-muted-foreground">{c.ctaBody}</p>
          <div className="mt-6 flex flex-col gap-3 sm:flex-row">
            <TrackedLink href={MESSENGER} event="dol_cta_click" params={{ from: 'cta' }}
              className="flex h-12 items-center justify-center gap-2 rounded-full bg-primary px-6 text-sm font-semibold text-white transition-[background-color,transform] duration-150 ease-out active:scale-[0.97] hover:bg-teal-dark focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2">
              <MessageCircle className="h-4 w-4" aria-hidden />
              {c.ctaMessenger}
              <ArrowRight className="h-4 w-4" aria-hidden />
            </TrackedLink>
            <Link href={`/${locale}/services/immigration/eb3`}
              className="flex h-12 items-center justify-center gap-2 rounded-full border border-primary/25 bg-white px-6 text-sm font-semibold text-charcoal transition-[border-color,color,transform] duration-150 ease-out active:scale-[0.97] hover:border-primary/50 hover:text-primary">
              {c.ctaEb3}
            </Link>
          </div>
        </section>

        <p className="mt-10 max-w-3xl text-sm text-muted-foreground">{c.disclaimer}</p>
      </div>
    </div>
  );
}
