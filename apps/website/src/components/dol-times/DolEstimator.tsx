'use client';

// "When will my case be decided?" box (spec 2026-12-02 §8.2). The result lives in the URL
// (?step=&filed=&queue=&source=) so it can be shared; GA4 never receives the filing month.
import { useCallback, useEffect, useState } from 'react';
import { Link2, MessageCircle } from 'lucide-react';
import type { Locale } from '@/lib/i18n/config';
import { trackGa } from '@/lib/analytics/events';
import { DOL_COPY, estimateSentence } from '@/lib/dol-times/copy';
import { cleanPageLocation, estimate, parseEstimateParams, parseFiledInput, toEstimateParams, type Estimate, type EstimateInput, type WageSource } from '@/lib/dol-times/estimate';
import { PWD_QUEUES, type DolSnapshot, type PwdQueue } from '@/lib/dol-times/types';
import { FLAG_SEARCH_URL } from './CaseStatusGuide';

const MESSENGER = 'https://m.me/mannaonesolution?ref=dol-times';
const thisMonth = () => new Date().toISOString().slice(0, 7);

interface Outcome { input: EstimateInput; result: Estimate }

/** GA4 attaches the page URL to every hit; send it without ?filed= so the filing month never leaves. */
const track = (event: string, params: Record<string, string>) =>
  trackGa(event, { ...params, page_location: cleanPageLocation(window.location.href) });

export default function DolEstimator({ locale, snapshot }: { locale: Locale; snapshot: DolSnapshot }) {
  const c = DOL_COPY[locale];
  const [step, setStep] = useState<'perm' | 'pwd'>('perm');
  const [filed, setFiled] = useState('');
  const [queue, setQueue] = useState<PwdQueue>('PERM');
  const [source, setSource] = useState<WageSource>('oews');
  const [outcome, setOutcome] = useState<Outcome | null>(null);
  const [copied, setCopied] = useState(false);
  const [filedError, setFiledError] = useState(false);

  const run = useCallback((input: EstimateInput, from: 'form' | 'link') => {
    const result = estimate(input, snapshot, new Date().toISOString().slice(0, 10));
    setOutcome({ input, result });
    setCopied(false);
    const url = new URL(window.location.href);
    url.search = toEstimateParams(input).toString();
    url.hash = 'uoc-tinh';
    window.history.replaceState(null, '', url);
    const params: Record<string, string> = { step: input.step, kind: result.kind, from };
    if (input.step === 'pwd') { params.queue = input.queue; params.source = input.source; }
    track('dol_estimate', params);
  }, [snapshot]);

  // A shared link opens straight on its result; junk params are ignored.
  useEffect(() => {
    const fromUrl = parseEstimateParams(new URLSearchParams(window.location.search));
    /* eslint-disable react-hooks/set-state-in-effect -- one-time sync from the URL, which only exists in the browser */
    if (fromUrl) {
      setStep(fromUrl.step); setFiled(fromUrl.filed);
      if (fromUrl.step === 'pwd') { setQueue(fromUrl.queue); setSource(fromUrl.source); }
      run(fromUrl, 'link');
    } else {
      setFiled(thisMonth());
    }
    /* eslint-enable react-hooks/set-state-in-effect */
  }, [run]);

  function submit(e: React.FormEvent) {
    e.preventDefault();
    const ym = parseFiledInput(filed);
    setFiledError(!ym);
    if (!ym) return;
    run(step === 'perm' ? { step, filed: ym } : { step, filed: ym, queue, source }, 'form');
  }

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setCopied(true);
      track('dol_share', { step: outcome?.input.step ?? step });
    } catch { /* clipboard blocked: the URL bar still has the link */ }
  }

  const sentence = outcome ? estimateSentence(outcome.result, outcome.input, locale) : null;
  const showFlag = outcome && (outcome.result.kind === 'past_average' || outcome.result.kind === 'in_process');
  const tone = outcome?.result.kind === 'past_average' ? 'text-amber-800' : 'text-primary';
  const field = 'mt-1 h-11 w-full rounded-xl border border-border bg-white px-3 text-charcoal focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary';

  return (
    <section id="uoc-tinh" aria-labelledby="dol-est" className="mt-12 scroll-mt-24 rounded-3xl border border-border bg-white p-5 sm:p-8">
      <h2 id="dol-est" className="text-2xl font-bold tracking-tight text-charcoal sm:text-3xl">{c.estTitle}</h2>

      <div role="group" aria-label={c.estTitle} className="mt-5 inline-flex rounded-full bg-surface p-1">
        {(['perm', 'pwd'] as const).map((s) => (
          <button key={s} type="button" aria-pressed={step === s} onClick={() => setStep(s)}
            className={`rounded-full px-4 py-2 text-sm font-semibold transition-colors duration-150 ${step === s ? 'bg-white text-charcoal shadow-sm' : 'text-muted-foreground hover:text-charcoal'}`}>
            {s === 'perm' ? c.estTabPerm : c.estTabPwd}
          </button>
        ))}
      </div>
      <p className="mt-3 max-w-2xl text-sm text-muted-foreground">{step === 'perm' ? c.estPermHelp : c.estPwdHelp}</p>

      <form onSubmit={submit} className="mt-5 grid gap-4 sm:grid-cols-[minmax(0,12rem)_1fr] sm:items-end">
        <label className="text-sm font-medium text-charcoal">
          {c.estFiled}
          <input type="month" required value={filed} min="2015-01" max="2035-12" placeholder="YYYY-MM"
            aria-invalid={filedError} aria-describedby={filedError ? 'dol-filed-error' : undefined}
            onChange={(e) => { setFiled(e.target.value); setFiledError(false); }} className={field} />
          {filedError && <span id="dol-filed-error" role="alert" className="mt-1 block text-xs font-normal text-red-700">{c.estFiledError}</span>}
        </label>
        {step === 'pwd' ? (
          <div className="grid gap-4 sm:grid-cols-2">
            <label className="text-sm font-medium text-charcoal">
              {c.estQueue}
              <select value={queue} onChange={(e) => setQueue(e.target.value as PwdQueue)} className={field}>
                {PWD_QUEUES.map((q) => <option key={q} value={q}>{q}</option>)}
              </select>
            </label>
            <label className="text-sm font-medium text-charcoal">
              {c.estSource}
              <select value={source} onChange={(e) => setSource(e.target.value as WageSource)} className={field}>
                <option value="oews">{c.estOews}</option>
                <option value="non_oews">{c.estNonOews}</option>
              </select>
            </label>
            <p className="text-xs text-muted-foreground sm:col-span-2">{c.estSourceHelp}</p>
          </div>
        ) : <div className="hidden sm:block" />}
        <button type="submit"
          className="h-12 rounded-full bg-primary px-6 text-sm font-semibold text-white transition-[background-color,transform] duration-150 ease-out active:scale-[0.97] hover:bg-teal-dark focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 sm:col-span-2 sm:w-fit">
          {c.estSubmit}
        </button>
      </form>

      <div aria-live="polite">
        {sentence && (
          <div className="mt-6 rounded-2xl bg-teal-light px-5 py-5 sm:px-6">
            <p className={`text-sm font-semibold ${tone}`}>{sentence.label}</p>
            {sentence.range && (
              <p className="mt-1 text-2xl font-bold tracking-tight text-charcoal sm:text-3xl">{sentence.range}</p>
            )}
            <p className="mt-2 max-w-2xl leading-relaxed text-charcoal">{sentence.why}</p>
            <div className="mt-4 flex flex-col gap-3 sm:flex-row sm:flex-wrap">
              <button type="button" onClick={copyLink}
                className="flex h-11 items-center justify-center gap-2 rounded-full border border-primary/25 bg-white px-5 text-sm font-semibold text-charcoal transition-[border-color,color,transform] duration-150 ease-out active:scale-[0.97] hover:border-primary/50 hover:text-primary">
                <Link2 className="h-4 w-4" aria-hidden />{copied ? c.estCopied : c.estCopy}
              </button>
              {showFlag && (
                <a href={FLAG_SEARCH_URL} target="_blank" rel="noopener" onClick={() => track('dol_flag_click', { from: 'estimate' })}
                  className="flex h-11 items-center justify-center rounded-full border border-primary/25 bg-white px-5 text-sm font-semibold text-charcoal transition-[border-color,color,transform] duration-150 ease-out active:scale-[0.97] hover:border-primary/50 hover:text-primary">
                  {c.estFlag}
                </a>
              )}
              <a href={MESSENGER} target="_blank" rel="noopener" onClick={() => track('dol_cta_click', { from: 'estimate' })}
                className="flex h-11 items-center justify-center gap-2 rounded-full bg-primary px-5 text-sm font-semibold text-white transition-[background-color,transform] duration-150 ease-out active:scale-[0.97] hover:bg-teal-dark">
                <MessageCircle className="h-4 w-4" aria-hidden />{c.estCta}
              </a>
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
