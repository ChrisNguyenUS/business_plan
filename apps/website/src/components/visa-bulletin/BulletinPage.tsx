// Shared body of /visa-bulletin (latest month) and /visa-bulletin/YYYY-MM.
import Link from 'next/link';
import { ArrowDown, ArrowRight, ArrowUp, FileCheck, MessageCircle } from 'lucide-react';
import type { Locale } from '@/lib/i18n/config';
import { CATEGORY_LABELS } from '@/lib/visa-bulletin/categories';
import { longDate, monthTitle, VB_COPY } from '@/lib/visa-bulletin/copy';
import { diffCutoffs, type CutoffChange } from '@/lib/visa-bulletin/diff';
import type { BulletinView } from '@/lib/visa-bulletin/public';
import { bulletinJsonLd } from '@/lib/visa-bulletin/seo';
import { codeToIso, formatShift, highlights } from '@/lib/visa-bulletin/summary';
import { serializeJsonLd } from '@/lib/seo/json-ld';
import BulletinCharts from './BulletinCharts';
import MonthTimeline from './MonthTimeline';
import PriorityDateChecker from './PriorityDateChecker';
import StickyMonthBar from './StickyMonthBar';

interface Props {
  locale: Locale;
  view: BulletinView;
  archive: boolean;
}

const MESSENGER = 'https://m.me/mannaonesolution?ref=visa-bulletin';

function changeText(ch: CutoffChange, locale: Locale): string {
  const c = VB_COPY[locale];
  const from = codeToIso(ch.from);
  const to = codeToIso(ch.to);
  if (from && to) return formatShift(from, to, locale);
  return { to_current: c.toCurrent, from_current: c.fromCurrent, to_unavailable: c.toUnavailable, from_unavailable: c.fromUnavailable }[
    ch.direction as 'to_current' | 'from_current' | 'to_unavailable' | 'from_unavailable'
  ] ?? '';
}

export default function BulletinPage({ locale, view, archive }: Props) {
  const c = VB_COPY[locale];
  const { bulletin, cutoffs, previous, months } = view;
  const month = bulletin.month;
  const latest = months.at(-1)!;
  const updatedIso = (bulletin.published_at ?? bulletin.updated_at).slice(0, 10);
  const fam = bulletin.uscis_family_chart;
  const emp = bulletin.uscis_employment_chart;
  const chartName = (x: string) => c.charts[x as 'final_action'];
  const uscisLine = !fam || !emp ? c.uscisUnknown : fam === emp ? c.uscisBoth(chartName(fam)) : c.uscisSplit(chartName(fam), chartName(emp));

  const column = cutoffs.some((x) => x.country === 'VN') ? 'VN' : 'ALL';
  const changes = previous ? highlights(diffCutoffs(previous.cutoffs, cutoffs), column) : [];

  return (
    <div className="pb-24 pt-10 lg:pt-14 [--font-vb-mono:var(--font-jetbrains)]">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: serializeJsonLd(bulletinJsonLd(locale, month, archive, bulletin.source_url)) }} />
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <nav aria-label="Breadcrumb" className="mb-8 text-sm text-muted-foreground">
          <Link href={`/${locale}`} className="hover:text-primary">{c.home}</Link>
          <span className="mx-2" aria-hidden>›</span>
          {archive ? (
            <>
              <Link href={`/${locale}/visa-bulletin`} className="hover:text-primary">{c.title}</Link>
              <span className="mx-2" aria-hidden>›</span>
              <span>{monthTitle(month, locale)}</span>
            </>
          ) : <span>{c.title}</span>}
        </nav>

        <header className="grid gap-6 lg:grid-cols-[1fr_auto] lg:items-end">
          <h1 className="text-[2.75rem] font-bold leading-[1.02] tracking-[-0.03em] text-charcoal sm:text-6xl lg:text-7xl">
            <span className="block whitespace-nowrap">{c.title}</span>
            <span className="block whitespace-nowrap text-muted-foreground/80">{monthTitle(month, locale)}</span>
          </h1>
          <p className="max-w-md text-lg leading-relaxed text-charcoal lg:pb-2">{c.lead}</p>
        </header>

        <p className="mt-6 text-sm text-muted-foreground">
          {month === latest && <>{c.updated} {longDate(updatedIso, locale)}</>}
          {bulletin.source_url && (
            <>
              {month === latest && <span className="mx-2" aria-hidden>·</span>}
              {c.source}:{' '}
              <a href={bulletin.source_url} target="_blank" rel="noopener" className="text-primary hover:underline">{c.sourceName}</a>
            </>
          )}
        </p>

        {archive && month !== latest && (
          <p className="mt-6 rounded-xl bg-surface px-4 py-3 text-sm text-charcoal">
            {c.archiveNotice}{' '}
            <Link href={`/${locale}/visa-bulletin`} className="font-semibold text-primary hover:underline">{c.seeCurrent} →</Link>
          </p>
        )}

        <div id="vb-timeline" className="mt-8">
          <MonthTimeline locale={locale} months={months} active={month} latestHref={`/${locale}/visa-bulletin`} />
        </div>

        {/* Old months: the same USCIS facts, labelled as no longer in effect. */}
        <div className={`mt-8 rounded-2xl px-5 py-4 sm:px-6 ${month === latest ? 'bg-teal-light' : 'bg-amber-50'}`}>
          <p className={`text-sm font-semibold ${month === latest ? 'text-primary' : 'text-amber-800'}`}>{month === latest ? c.inEffect : c.superseded}</p>
          <p className="mt-1 text-charcoal">{uscisLine}</p>
          <p className="mt-1 text-sm text-muted-foreground">{c.abroadNote}</p>
        </div>

        {/* key: a new month starts on its own designated chart instead of keeping the last tab */}
        <BulletinCharts
          key={month}
          locale={locale}
          cutoffs={cutoffs}
          previous={previous?.cutoffs ?? null}
          uscisFamily={fam}
          uscisEmployment={emp}
        />

        <p className="mt-6 text-sm text-muted-foreground">{c.currentHelp} {c.unavailableHelp}</p>

        <section aria-labelledby="vb-changes" className="mt-20">
          <h2 id="vb-changes" className="text-2xl font-bold tracking-tight text-charcoal sm:text-3xl">
            {previous ? c.changesTitle(monthTitle(previous.month, locale)) : locale === 'vi' ? 'Thay đổi' : 'Changes'}
          </h2>
          {!previous ? (
            <p className="mt-3 text-charcoal">{c.changesFirst}</p>
          ) : changes.length === 0 ? (
            <p className="mt-3 text-charcoal">{c.changesNone}</p>
          ) : (
            <>
              <p className="mt-2 text-sm text-muted-foreground">{c.changesColumnNote}</p>
              <ul className="mt-5 grid gap-x-10 sm:grid-cols-2">
                {changes.map((ch) => {
                  const up = ch.direction === 'forward' || ch.direction === 'to_current' || ch.direction === 'from_unavailable';
                  return (
                    <li key={`${ch.chart}${ch.category}`} className="flex items-baseline gap-3 border-b border-border/70 py-3">
                      {up ? <ArrowUp className="h-4 w-4 shrink-0 translate-y-0.5 text-primary" aria-hidden />
                        : <ArrowDown className="h-4 w-4 shrink-0 translate-y-0.5 text-red-600" aria-hidden />}
                      <span className="flex-1">
                        <span className="font-semibold text-charcoal">{CATEGORY_LABELS[ch.category].code}</span>{' '}
                        <span className="text-charcoal">{CATEGORY_LABELS[ch.category][locale]}</span>
                        <span className="block text-sm text-muted-foreground">
                          {c.charts[ch.chart]} · <span className="[font-family:var(--font-vb-mono),ui-monospace,monospace]">{ch.from} → {ch.to}</span>
                        </span>
                      </span>
                      <span className={`text-right text-sm font-medium ${up ? 'text-primary' : 'text-red-700'}`}>{changeText(ch, locale)}</span>
                    </li>
                  );
                })}
              </ul>
            </>
          )}
        </section>

        <section aria-labelledby="vb-faq" className="mt-20 grid gap-8 lg:grid-cols-[1fr_2fr]">
          <h2 id="vb-faq" className="text-2xl font-bold tracking-tight text-charcoal sm:text-3xl">{c.faqTitle}</h2>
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
          </div>
        </section>

        <section aria-labelledby="vb-cta" className="mt-20 rounded-3xl border border-primary/20 bg-teal-light px-6 py-8 sm:px-10 sm:py-10">
          <span className="mb-4 flex h-12 w-12 items-center justify-center rounded-xl bg-white text-primary shadow-sm">
            <FileCheck className="h-6 w-6" aria-hidden />
          </span>
          <h2 id="vb-cta" className="max-w-2xl text-2xl font-bold tracking-tight text-charcoal sm:text-3xl">{c.ctaTitle}</h2>
          <p className="mt-2 max-w-2xl leading-relaxed text-muted-foreground">{c.ctaBody}</p>
          <div className="mt-6 flex flex-col gap-3 sm:flex-row">
            <a href={MESSENGER} target="_blank" rel="noopener"
              className="flex h-12 items-center justify-center gap-2 rounded-full bg-primary px-6 text-sm font-semibold text-white transition-[background-color,transform] duration-150 ease-out active:scale-[0.97] hover:bg-teal-dark focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2">
              <MessageCircle className="h-4 w-4" aria-hidden />
              {c.ctaMessenger}
              <ArrowRight className="h-4 w-4" aria-hidden />
            </a>
            <Link href={`/${locale}/contact`}
              className="flex h-12 items-center justify-center gap-2 rounded-full border border-primary/25 bg-white px-6 text-sm font-semibold text-charcoal transition-[border-color,color,transform] duration-150 ease-out active:scale-[0.97] hover:border-primary/50 hover:text-primary">
              {c.ctaContact}
            </Link>
          </div>
        </section>

        <p className="mt-10 max-w-3xl text-sm text-muted-foreground">{c.disclaimer}</p>
      </div>
      <StickyMonthBar locale={locale} months={months} active={month} latestHref={`/${locale}/visa-bulletin`} watchId="vb-timeline" />
      {/* On every month's page; it always checks against the newest bulletin. */}
      <PriorityDateChecker
        locale={locale}
        bulletin={{
          month: view.latest.bulletin.month,
          uscisFamilyChart: view.latest.bulletin.uscis_family_chart,
          uscisEmploymentChart: view.latest.bulletin.uscis_employment_chart,
          cutoffs: view.latest.cutoffs,
        }}
      />
    </div>
  );
}
