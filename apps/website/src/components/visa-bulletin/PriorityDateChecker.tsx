'use client';

// "Is my priority date current?" (spec 2026-12-01 §8.3): floating pill → form → result.
// The result lives in the URL (?cat=&born=&at=&pd=) so it can be shared on Zalo/Messenger.
import { useCallback, useEffect, useRef, useState } from 'react';
import { ArrowRight, CalendarCheck, Check, Link2, X } from 'lucide-react';
import type { Locale } from '@/lib/i18n/config';
import { supabase } from '@/lib/supabase';
import { trackGa } from '@/lib/analytics/events';
import { CATEGORY_LABELS, EMPLOYMENT_BASE_ROWS, FAMILY_ROWS, type Category } from '@/lib/visa-bulletin/categories';
import { checkPriorityDate, type BulletinForCheck, type CheckInput, type CheckResult, type Estimate } from '@/lib/visa-bulletin/check';
import { BIRTH_COUNTRIES, parseCheckParams, seriesStats, toCheckParams, type SeriesStats } from '@/lib/visa-bulletin/checker';
import { CHECK_COPY, monthTitle, VB_COPY } from '@/lib/visa-bulletin/copy';
import { formatViDate, toBulletinCode } from '@/lib/visa-bulletin/format';
import { fetchSeries } from '@/lib/visa-bulletin/series';
import MovementChart from './MovementChart';

const MESSENGER = 'https://m.me/mannaonesolution?ref=visa-bulletin-check';

interface Props {
  locale: Locale;
  bulletin: BulletinForCheck;
}

type Outcome = { input: CheckInput; result: CheckResult; stats: SeriesStats | null; failed: boolean };

function categoryOptions(bulletin: BulletinForCheck): { family: Category[]; employment: Category[] } {
  const present = new Set(bulletin.cutoffs.map((c) => c.category));
  const eb5: Category[] = ['EB5_UNRESERVED', 'EB5_RURAL', 'EB5_HIGH_UNEMP', 'EB5_INFRA', 'EB5_UNRESERVED_RC', 'EB5_NRC', 'EB5_RC'];
  return {
    family: FAMILY_ROWS.filter((c) => present.has(c)),
    employment: [...EMPLOYMENT_BASE_ROWS, ...eb5].filter((c) => present.has(c)),
  };
}

function estimateText(e: Estimate | null, status: CheckResult['status'], locale: Locale): string {
  const t = CHECK_COPY[locale];
  if (status === 'current') return t.reached;
  if (!e) return '—';
  if (e.kind === 'over_30_years') return t.estimate.over30;
  if (e.kind === 'unknown') return e.reason === 'not_enough_history' ? t.estimate.notEnough : t.estimate.notMoving;
  const [y1, m1] = e.earliest.split('-').map(Number);
  const [y2, m2] = e.latest.split('-').map(Number);
  if (e.earliest === e.latest) return t.estimate.oneMonth(monthTitle(e.earliest, locale));
  if (y1 === y2) return t.estimate.sameYear(m1, m2, y1);
  return t.estimate.years(y1, y2);
}

export default function PriorityDateChecker({ locale, bulletin }: Props) {
  const t = CHECK_COPY[locale];
  const vb = VB_COPY[locale];
  const options = categoryOptions(bulletin);
  const [formOpen, setFormOpen] = useState(false);
  const [category, setCategory] = useState<Category>(locale === 'vi' ? 'F4' : 'F1');
  const [born, setBorn] = useState<CheckInput['birthCountry']>(locale === 'vi' ? 'VN' : 'OTHER');
  const [filing, setFiling] = useState<CheckInput['filing']>('abroad');
  const [pd, setPd] = useState('');
  const [loading, setLoading] = useState(false);
  const [outcome, setOutcome] = useState<Outcome | null>(null);
  const [copied, setCopied] = useState(false);
  const dialogRef = useRef<HTMLDivElement>(null);

  const run = useCallback(async (input: CheckInput, source: 'form' | 'link') => {
    setLoading(true);
    const first = checkPriorityDate(input, bulletin, []);
    let stats: SeriesStats | null = null;
    let failed = false;
    let result = first;
    try {
      const series = await fetchSeries(supabase, first.chart, input.category, first.column);
      result = checkPriorityDate(input, bulletin, series);
      stats = seriesStats(series);
    } catch {
      failed = first.status === 'not_yet';
    }
    setOutcome({ input, result, stats, failed });
    setFormOpen(false);
    setLoading(false);
    const url = new URL(window.location.href);
    url.search = toCheckParams(input).toString();
    url.hash = '';
    window.history.replaceState(null, '', url);
    trackGa('vb_check', { category: input.category, born: input.birthCountry, filing: input.filing, status: result.status, source });
  }, [bulletin]);

  // A shared link opens straight on its result; #kiem-tra opens the form.
  useEffect(() => {
    const fromUrl = parseCheckParams(new URLSearchParams(window.location.search));
    /* eslint-disable react-hooks/set-state-in-effect -- one-time sync from the URL, which only exists in the browser */
    if (fromUrl) {
      setCategory(fromUrl.category); setBorn(fromUrl.birthCountry); setFiling(fromUrl.filing); setPd(fromUrl.priorityDate);
      void run(fromUrl, 'link');
    } else if (window.location.hash === '#kiem-tra') {
      setFormOpen(true);
    }
    /* eslint-enable react-hooks/set-state-in-effect */
  }, [run]);

  // The Tools menu links here with #kiem-tra; on this page that is only a hash change.
  useEffect(() => {
    const onHash = () => { if (window.location.hash === '#kiem-tra') setFormOpen(true); };
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);

  // Escape closes whichever layer is open; focus moves into the result.
  useEffect(() => {
    if (!formOpen && !outcome) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (outcome) closeResult(); else setFormOpen(false);
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  });
  useEffect(() => { if (outcome) dialogRef.current?.focus(); }, [outcome]);

  function closeResult() {
    setOutcome(null);
    setCopied(false);
    const url = new URL(window.location.href);
    url.search = '';
    window.history.replaceState(null, '', url);
  }

  function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!pd) return;
    void run({ category, birthCountry: born, filing, priorityDate: pd }, 'form');
  }

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setCopied(true);
      trackGa('vb_share', { category: outcome?.input.category });
    } catch { /* clipboard blocked: the URL bar still has the link */ }
  }

  const field = 'block w-full rounded-xl bg-white/10 px-3 py-2.5 text-white outline-none focus-visible:ring-2 focus-visible:ring-primary';
  const label = 'mb-1.5 block text-sm text-white/60';

  return (
    <>
      {/* Pill */}
      {!formOpen && !outcome && (
        <button
          type="button"
          onClick={() => setFormOpen(true)}
          className="fixed bottom-5 left-4 z-40 flex max-w-[calc(100%-6.5rem)] items-center gap-3 rounded-full bg-charcoal py-2 pl-4 pr-2 sm:left-1/2 sm:max-w-none sm:-translate-x-1/2 sm:pl-5 text-white shadow-[0_8px_30px_rgba(0,0,0,0.25)] transition-transform active:scale-[0.97]"
        >
          <CalendarCheck className="h-5 w-5 text-teal-200" aria-hidden />
          <span className="truncate text-sm font-semibold sm:hidden">{t.openFull}</span>
          <span className="hidden whitespace-nowrap text-base font-semibold sm:inline">{t.pill}</span>
          <span className="flex h-9 w-9 items-center justify-center rounded-full bg-primary"><ArrowRight className="h-4 w-4" aria-hidden /></span>
        </button>
      )}

      {/* Form */}
      {formOpen && (
        <div className="fixed inset-x-0 bottom-0 z-[60] px-2 pb-2 sm:px-4 sm:pb-4" role="dialog" aria-modal="false" aria-labelledby="vb-check-title">
          <form onSubmit={submit} className="mx-auto max-w-5xl rounded-3xl bg-charcoal p-5 text-white shadow-[0_-8px_40px_rgba(0,0,0,0.25)] sm:p-6">
            <div className="mb-4 flex items-center justify-between">
              <h2 id="vb-check-title" className="flex items-center gap-2 text-base font-semibold">
                <CalendarCheck className="h-5 w-5 text-teal-200" aria-hidden /> {t.formTitle}
              </h2>
              <button type="button" onClick={() => setFormOpen(false)} className="rounded-full p-2 text-white/70 hover:bg-white/10" aria-label={t.close}>
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="grid gap-4 md:grid-cols-[1.3fr_1fr_1.2fr_1fr_auto] md:items-end">
              <label className="block">
                <span className={label}>{t.category}</span>
                <select value={category} onChange={(e) => setCategory(e.target.value as Category)} className={field}>
                  <optgroup label={t.family} className="text-charcoal">
                    {options.family.map((k) => <option key={k} value={k}>{CATEGORY_LABELS[k].code} · {CATEGORY_LABELS[k][locale]}</option>)}
                  </optgroup>
                  <optgroup label={t.employment} className="text-charcoal">
                    {options.employment.map((k) => <option key={k} value={k}>{CATEGORY_LABELS[k].code} · {CATEGORY_LABELS[k][locale]}</option>)}
                  </optgroup>
                </select>
              </label>
              <label className="block">
                <span className={label}>{t.born}</span>
                <select value={born} onChange={(e) => setBorn(e.target.value as CheckInput['birthCountry'])} className={field}>
                  {BIRTH_COUNTRIES.map((k) => <option key={k} value={k} className="text-charcoal">{t.countries[k]}</option>)}
                </select>
              </label>
              <fieldset>
                <legend className={label}>{t.where}</legend>
                <div className="grid grid-cols-2 gap-1 rounded-xl bg-white/10 p-1">
                  {([['in_us', t.inUs, t.inUsSub], ['abroad', t.abroad, t.abroadSub]] as const).map(([v, name, sub]) => (
                    <label key={v} className={`cursor-pointer rounded-lg px-2 py-1.5 text-center text-sm transition-colors has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-primary ${filing === v ? 'bg-white text-charcoal' : 'text-white/80 hover:bg-white/10'}`}>
                      <input type="radio" name="vb-filing" value={v} checked={filing === v} onChange={() => setFiling(v)} className="sr-only" />
                      <span className="block font-semibold leading-tight">{name}</span>
                      <span className={`block text-[11px] leading-tight ${filing === v ? 'text-muted-foreground' : 'text-white/50'}`}>{sub}</span>
                    </label>
                  ))}
                </div>
              </fieldset>
              <label className="block">
                <span className={label}>{t.pd}</span>
                <input type="date" required value={pd} min="1970-01-01" max="2100-12-31" onChange={(e) => setPd(e.target.value)} className={`${field} [color-scheme:dark]`} />
              </label>
              <button type="submit" disabled={loading || !pd}
                className="flex h-12 items-center justify-center gap-2 rounded-full bg-primary px-6 font-semibold transition-colors hover:bg-teal-dark disabled:opacity-50 md:w-12 md:px-0">
                <span className="md:sr-only">{loading ? t.loading : t.submit}</span>
                <ArrowRight className="h-5 w-5" aria-hidden />
              </button>
            </div>
            <p className="mt-3 text-xs text-white/50">{t.pdHelp} {t.bornHelp}</p>
          </form>
        </div>
      )}

      {/* Result */}
      {outcome && (
        <div className="fixed inset-0 z-[60] flex items-end justify-center bg-black/40 sm:items-center sm:p-6" onClick={closeResult}>
          <div
            ref={dialogRef}
            tabIndex={-1}
            role="dialog"
            aria-modal="true"
            aria-labelledby="vb-result-title"
            onClick={(e) => e.stopPropagation()}
            className="max-h-[92vh] w-full max-w-3xl overflow-y-auto rounded-t-3xl bg-white p-6 shadow-[0_20px_60px_rgba(0,0,0,0.3)] outline-none sm:rounded-3xl sm:p-10"
          >
            <ResultView outcome={outcome} locale={locale} bulletinMonth={bulletin.month} />

            <div className="mt-8 flex flex-wrap gap-3">
              <button type="button" onClick={copyLink} className="inline-flex items-center gap-2 rounded-full bg-surface px-4 py-2.5 text-sm font-semibold text-charcoal hover:bg-teal-light">
                {copied ? <Check className="h-4 w-4 text-primary" aria-hidden /> : <Link2 className="h-4 w-4" aria-hidden />}
                {copied ? t.copied : t.copyLink}
              </button>
              <a href={MESSENGER} target="_blank" rel="noopener" onClick={() => trackGa('vb_cta_click', { category: outcome.input.category, status: outcome.result.status })}
                className="inline-flex items-center rounded-full bg-primary px-4 py-2.5 text-sm font-semibold text-white hover:bg-teal-dark">
                {t.ask}
              </a>
              <button type="button" onClick={() => { closeResult(); setFormOpen(true); }} className="inline-flex items-center rounded-full px-4 py-2.5 text-sm font-semibold text-charcoal hover:bg-surface">
                {t.again}
              </button>
              <button type="button" onClick={closeResult} className="ml-auto rounded-full p-2.5 text-muted-foreground hover:bg-surface" aria-label={t.close}>
                <X className="h-5 w-5" />
              </button>
            </div>
            <p className="mt-6 text-xs text-muted-foreground">{vb.disclaimer}</p>
          </div>
        </div>
      )}
    </>
  );
}

function ResultView({ outcome, locale, bulletinMonth }: { outcome: Outcome; locale: Locale; bulletinMonth: string }) {
  const t = CHECK_COPY[locale];
  const vb = VB_COPY[locale];
  const { input, result, stats, failed } = outcome;
  const cat = CATEGORY_LABELS[input.category];
  const cutoff = result.cutoff;
  const cutoffText = !cutoff ? '—' : cutoff.kind === 'current' ? 'C' : cutoff.kind === 'unavailable' ? 'U' : toBulletinCode(cutoff.cutoffDate!);
  const statusTone = {
    current: 'bg-teal-light text-primary',
    not_yet: 'bg-amber-50 text-amber-900',
    unavailable: 'bg-red-50 text-red-800',
    no_data: 'bg-surface text-muted-foreground',
  }[result.status];
  const pace = stats?.pace24 ?? null;
  const paceText = pace === null ? '—' : pace <= 0 ? t.retreating : t.perMonth(Math.round(pace));
  const reason = result.chartReason === 'uscis' ? t.reason.uscis(vb.charts[result.chart], monthTitle(bulletinMonth, locale))
    : result.chartReason === 'consular' ? t.reason.consular : t.reason.uscis_unknown;
  const facts: [string, string][] = [
    [t.chartLabel, vb.charts[result.chart]],
    [t.cutoffLabel, cutoffText],
    [t.estimateLabel, estimateText(result.estimate, result.status, locale)],
    [t.paceLabel, paceText],
  ];

  return (
    <div>
      <p className="text-sm text-muted-foreground">{input.filing === 'in_us' ? `${t.inUs} · ${t.inUsSub}` : `${t.abroad} · ${t.abroadSub}`}</p>
      <h2 id="vb-result-title" className="mt-4 text-4xl font-bold leading-[1.05] tracking-[-0.03em] text-charcoal sm:text-5xl">
        <span className="block">{cat.code}</span>
        <span className="block text-2xl text-muted-foreground/90 sm:text-3xl">{cat[locale]}</span>
      </h2>
      <p className="mt-3 text-charcoal">
        {t.countries[input.birthCountry]} · {t.pd} {locale === 'vi' ? formatViDate(input.priorityDate) : input.priorityDate}
      </p>

      <div className={`mt-6 flex items-center justify-between rounded-2xl px-5 py-4 ${statusTone}`}>
        <span className="text-sm font-medium">{t.statusLabel}</span>
        <span className="text-lg font-bold">{t.status[result.status]}</span>
      </div>

      <dl className="mt-6 grid gap-x-10 sm:grid-cols-2">
        {facts.map(([k, v]) => (
          <div key={k} className="flex items-baseline justify-between gap-4 border-b border-border/70 py-3">
            <dt className="text-sm text-muted-foreground">{k}</dt>
            <dd className={`text-right font-semibold text-charcoal ${k === t.cutoffLabel ? '[font-family:var(--font-vb-mono),ui-monospace,monospace]' : ''}`}>{v}</dd>
          </div>
        ))}
      </dl>

      {failed && <p className="mt-4 text-sm text-amber-800">{t.error}</p>}

      {stats && stats.recent.length > 0 && (
        <section className="mt-8 rounded-2xl bg-surface p-5">
          <h3 className="text-sm font-semibold text-charcoal">{t.movementTitle}</h3>
          <div className="mt-3"><MovementChart moves={stats.recent} locale={locale} /></div>
          <dl className="mt-4 grid grid-cols-3 gap-3">
            {([
              [t.stats.pace, stats.pace24 === null ? '—' : t.stats.days(Math.round(stats.pace24))],
              [t.stats.stall, t.stats.months(stats.longestStall24)],
              [t.stats.retro, String(stats.retrogressions24)],
            ] as const).map(([k, v]) => (
              <div key={k} className="rounded-xl bg-white p-3">
                <dt className="text-xs text-muted-foreground">{k}</dt>
                <dd className="mt-2 text-xl font-bold text-charcoal sm:text-2xl">{v}</dd>
              </div>
            ))}
          </dl>
        </section>
      )}

      <p className="mt-6 text-sm text-charcoal">{reason}</p>
      {result.status === 'not_yet' && <p className="mt-2 text-sm text-muted-foreground">{t.estimateNote}</p>}
    </div>
  );
}
