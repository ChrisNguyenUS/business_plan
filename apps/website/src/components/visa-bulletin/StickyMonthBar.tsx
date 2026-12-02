'use client';

// Compact bar pinned under the site navbar once the big month timeline has
// scrolled away: title, a short run of month ticks around the one being read,
// and the month itself. The table header sticks right below it.
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import type { Locale } from '@/lib/i18n/config';
import { monthShort, VB_COPY } from '@/lib/visa-bulletin/copy';
import { addMonths, monthKey } from '@/lib/visa-bulletin/format';

interface Props {
  locale: Locale;
  months: string[];
  active: string;
  latestHref: string;
  /** id of the element whose leaving the screen shows this bar */
  watchId: string;
}

const EN = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const AROUND = 9;

export default function StickyMonthBar({ locale, months, active, latestHref, watchId }: Props) {
  const c = VB_COPY[locale];
  const router = useRouter();
  const [shown, setShown] = useState(false);

  useEffect(() => {
    const el = document.getElementById(watchId);
    if (!el) return;
    // Show once the watched block has fully scrolled up under the navbar.
    const io = new IntersectionObserver(([e]) => setShown(!e.isIntersecting && e.boundingClientRect.top < 0), { threshold: 0 });
    io.observe(el);
    return () => io.disconnect();
  }, [watchId]);

  const latest = months.at(-1);
  const href = (m: string) => (m === latest ? latestHref : `/${locale}/visa-bulletin/${monthKey(m)}`);
  const i = months.indexOf(active);
  const prev = i > 0 ? months[i - 1] : null;
  const next = i >= 0 && i < months.length - 1 ? months[i + 1] : null;
  // Real calendar months around the active one (gaps in the data show as faint ticks).
  const have = new Set(months);
  const run = Array.from({ length: AROUND * 2 + 1 }, (_, k) => addMonths(active, k - AROUND))
    .filter((m) => m >= months[0] && m <= months.at(-1)!);
  const mm = Number(active.slice(5, 7));
  const name = locale === 'vi' ? `Tháng ${mm}` : EN[mm - 1];

  const arrow = 'flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-border bg-white text-charcoal transition-[background-color,transform] duration-150 ease-out active:scale-[0.95] hover:bg-surface';
  const arrowOff = 'flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-border/50 text-muted-foreground/40';

  return (
    <div
      aria-hidden={!shown}
      className={`fixed inset-x-0 top-16 z-40 pt-2 transition-[opacity,transform] duration-200 ease-[cubic-bezier(0.23,1,0.32,1)] lg:top-20 ${shown ? 'translate-y-0 opacity-100' : 'pointer-events-none -translate-y-2 opacity-0'}`}
    >
      {/* Same frame as the page content: max-w-7xl with the site's side padding */}
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
      <div className="flex h-14 items-center gap-3 rounded-2xl border border-border bg-white/95 px-4 shadow-[0_8px_24px_rgba(0,0,0,0.08)] backdrop-blur sm:px-6">
        <span className="hidden shrink-0 text-lg font-bold tracking-tight text-charcoal sm:block">{c.title}</span>

        <nav aria-label={c.pickMonth} className="flex min-w-0 flex-1 items-center justify-center gap-2">
          {prev ? (
            <Link href={href(prev)} scroll={false} tabIndex={shown ? 0 : -1} className={arrow} aria-label={`${c.prev}: ${monthShort(prev, locale)}`}>
              <ChevronLeft className="h-4 w-4" />
            </Link>
          ) : <span className={arrowOff} aria-hidden><ChevronLeft className="h-4 w-4" /></span>}
          <ol className="hidden h-9 items-center md:flex">
            {run.map((m) => (
              <li key={m} className="flex h-full w-[22px] justify-center">
                {have.has(m) ? (
                  <Link href={href(m)} prefetch={false} onMouseEnter={() => router.prefetch(href(m))} scroll={false} tabIndex={-1} title={monthShort(m, locale)} className="group flex h-full w-full items-center justify-center">
                    <span className={`block rounded-full transition-all ${m === active ? 'h-8 w-[2px] bg-charcoal' : 'h-5 w-px bg-charcoal/20 group-hover:h-7 group-hover:bg-charcoal/60'}`} />
                  </Link>
                ) : (
                  <span title={`${monthShort(m, locale)}: ${c.missingMonth}`} className="flex h-full w-full items-center justify-center">
                    <span className="block h-5 w-px border-l border-dashed border-charcoal/25" />
                  </span>
                )}
              </li>
            ))}
          </ol>
          {next ? (
            <Link href={href(next)} scroll={false} tabIndex={shown ? 0 : -1} className={arrow} aria-label={`${c.next}: ${monthShort(next, locale)}`}>
              <ChevronRight className="h-4 w-4" />
            </Link>
          ) : <span className={arrowOff} aria-hidden><ChevronRight className="h-4 w-4" /></span>}
        </nav>

        <span className="shrink-0 text-lg font-semibold tracking-tight text-charcoal">
          {name} <span className="text-muted-foreground">{active.slice(0, 4)}</span>
        </span>
      </div>
      </div>
    </div>
  );
}
