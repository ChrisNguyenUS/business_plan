'use client';

import { useEffect, useRef } from 'react';
import Link from 'next/link';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import type { Locale } from '@/lib/i18n/config';
import { monthShort, VB_COPY } from '@/lib/visa-bulletin/copy';
import { monthKey } from '@/lib/visa-bulletin/format';

interface Props {
  locale: Locale;
  months: string[];
  active: string;
  /** href of the latest month (the main page, not its archive URL) */
  latestHref: string;
}

/** One tick per published month; each tick is a crawlable link. */
export default function MonthTimeline({ locale, months, active, latestHref }: Props) {
  const c = VB_COPY[locale];
  const scroller = useRef<HTMLDivElement>(null);
  const activeRef = useRef<HTMLAnchorElement>(null);
  const latest = months.at(-1);
  const href = (m: string) => (m === latest ? latestHref : `/${locale}/visa-bulletin/${monthKey(m)}`);
  const i = months.indexOf(active);
  const prev = i > 0 ? months[i - 1] : null;
  const next = i >= 0 && i < months.length - 1 ? months[i + 1] : null;

  useEffect(() => {
    const s = scroller.current;
    const a = activeRef.current;
    if (!s || !a) return;
    const sr = s.getBoundingClientRect();
    const ar = a.getBoundingClientRect();
    s.scrollLeft += ar.left - sr.left - sr.width / 2 + ar.width / 2;
  }, [active]);

  const arrow = 'flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-surface text-charcoal transition-colors hover:bg-teal-light focus-visible:outline-2 focus-visible:outline-primary';
  const disabled = 'flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-surface text-muted-foreground/40';

  return (
    <nav aria-label={c.pickMonth} className="flex items-center gap-2">
      {prev ? (
        <Link href={href(prev)} className={arrow} aria-label={`${c.prev}: ${monthShort(prev, locale)}`} scroll={false}>
          <ChevronLeft className="h-5 w-5" />
        </Link>
      ) : <span className={disabled} aria-hidden><ChevronLeft className="h-5 w-5" /></span>}

      <div ref={scroller} className="relative min-w-0 flex-1 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        <ol className="flex items-end gap-0 px-2 pt-6">
          {months.map((m) => {
            const isActive = m === active;
            const [y, mm] = m.split('-').map(Number);
            return (
              <li key={m} className="relative">
                {mm === 1 && (
                  <span className="pointer-events-none absolute -top-6 left-0 text-xs font-medium text-muted-foreground">{y}</span>
                )}
                <Link
                  ref={isActive ? activeRef : undefined}
                  href={href(m)}
                  scroll={false}
                  aria-current={isActive ? 'page' : undefined}
                  aria-label={monthShort(m, locale)}
                  className="group flex h-10 w-3 items-end justify-center focus-visible:outline-2 focus-visible:outline-primary"
                >
                  <span className={`block w-px rounded-full transition-all ${isActive ? 'h-9 w-[3px] bg-primary' : mm === 1 ? 'h-6 bg-charcoal/50 group-hover:h-8 group-hover:bg-charcoal' : 'h-4 bg-charcoal/25 group-hover:h-7 group-hover:bg-charcoal'}`} />
                  <span className="pointer-events-none absolute bottom-11 left-1/2 z-10 hidden -translate-x-1/2 whitespace-nowrap rounded-md bg-charcoal px-2 py-1 text-xs text-white group-hover:block group-focus-visible:block">
                    {monthShort(m, locale)}
                  </span>
                </Link>
              </li>
            );
          })}
        </ol>
      </div>

      {next ? (
        <Link href={href(next)} className={arrow} aria-label={`${c.next}: ${monthShort(next, locale)}`} scroll={false}>
          <ChevronRight className="h-5 w-5" />
        </Link>
      ) : <span className={disabled} aria-hidden><ChevronRight className="h-5 w-5" /></span>}
    </nav>
  );
}
