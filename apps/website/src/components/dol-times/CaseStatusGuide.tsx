// "Check your case" guide: explains FLAG and links out. The search itself is never rebuilt
// (DOL guards it with anti-abuse verification); spec 2026-12-02 §8.5.
import type { Locale } from '@/lib/i18n/config';
import { DOL_COPY } from '@/lib/dol-times/copy';
import TrackedLink from './TrackedLink';

export const FLAG_SEARCH_URL = 'https://flag.dol.gov/case-status-search';

export default function CaseStatusGuide({ locale }: { locale: Locale }) {
  const c = DOL_COPY[locale];
  return (
    <section id="tra-cuu" aria-labelledby="dol-guide" className="mt-20 grid gap-8 lg:grid-cols-[1fr_2fr]">
      <h2 id="dol-guide" className="text-2xl font-bold tracking-tight text-charcoal sm:text-3xl">{c.guideTitle}</h2>
      <div>
        {c.guideBody.map((p) => <p key={p} className="mb-3 leading-relaxed text-charcoal">{p}</p>)}
        <h3 className="mt-6 text-sm font-semibold uppercase tracking-[0.08em] text-muted-foreground">{c.guideStatusesTitle}</h3>
        <dl className="mt-3 divide-y divide-border/70 border-y border-border/70">
          {c.guideStatuses.map((s) => (
            <div key={s.name} className="grid gap-1 py-3 sm:grid-cols-[11rem_1fr] sm:gap-4">
              <dt className="font-semibold text-charcoal [font-family:var(--font-jetbrains),ui-monospace,monospace] text-sm">{s.name}</dt>
              <dd className="text-charcoal">{s.text}</dd>
            </div>
          ))}
        </dl>
        <p className="mt-2 text-xs text-muted-foreground">{c.guideStatusesNote}</p>
        <TrackedLink href={FLAG_SEARCH_URL} event="dol_flag_click" params={{ from: 'guide' }}
          className="mt-6 inline-flex h-12 items-center justify-center rounded-full border border-primary/25 bg-white px-6 text-sm font-semibold text-charcoal transition-[border-color,color,transform] duration-150 ease-out active:scale-[0.97] hover:border-primary/50 hover:text-primary">
          {c.guideButton}
        </TrackedLink>
        <p className="mt-3 text-sm text-muted-foreground">{c.guideOld}</p>
      </div>
    </section>
  );
}
