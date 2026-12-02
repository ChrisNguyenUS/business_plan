'use client';

// Month scrubber: one tick per published month inside a card, year labels over
// January, prev/next buttons at the ends. Hovering (or focusing) a tick shows a
// dark pill with the month and darkens the ticks around it. Every tick is a
// crawlable link to that month's page.
import { useEffect, useRef, useState } from 'react';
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
  /** href of the latest month (the main page, not its archive URL) */
  latestHref: string;
}

/** px: left padding of the tick row, and the width the pinned year covers. */
const PAD = 24;
const PIN = 64;

const EN = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** Darker, taller and thicker the closer a tick is to the hovered one. */
function tone(distance: number | null): string {
  if (distance === 0) return 'h-[3.5rem] w-[2px] bg-charcoal';
  if (distance === 1) return 'h-[3.1rem] w-[1.5px] bg-charcoal/70';
  if (distance === 2) return 'h-12 w-px bg-charcoal/45';
  return 'h-12 w-px bg-charcoal/20';
}

export default function MonthTimeline({ locale, months, active, latestHref }: Props) {
  const c = VB_COPY[locale];
  const scroller = useRef<HTMLDivElement>(null);
  const activeRef = useRef<HTMLAnchorElement>(null);
  const router = useRouter();
  const [hover, setHover] = useState<number | null>(null);
  // Every calendar month from the first to the last bulletin, so ticks follow the real
  // calendar; months with no published bulletin get a faint tick and no link.
  const have = new Set(months);
  const allMonths: string[] = [];
  if (months.length) for (let m = months[0]; m <= months.at(-1)!; m = addMonths(m, 1)) allMonths.push(m);
  // The year pinned to the strip's left edge, and how far the strip has scrolled.
  const [edge, setEdge] = useState({ year: months[0]?.slice(0, 4) ?? '', scrollLeft: 0, tick: 28 });

  // Year of the tick under the pinned label; January labels that slide under it hide.
  function onScroll() {
    const s = scroller.current;
    const tick = (s?.querySelector('li') as HTMLElement | null)?.offsetWidth ?? 28;
    if (!s) return;
    const idx = Math.min(allMonths.length - 1, Math.max(0, Math.floor((s.scrollLeft + PIN - PAD) / tick)));
    setEdge({ year: allMonths[idx]?.slice(0, 4) ?? '', scrollLeft: s.scrollLeft, tick });
  }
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

  const pillMonth = (m: string) => {
    const mm = Number(m.slice(5, 7));
    return locale === 'vi' ? `Tháng ${mm}` : EN[mm - 1];
  };

  const end = 'flex w-9 shrink-0 items-center justify-center self-stretch rounded-xl border bg-white text-charcoal transition-[background-color,transform] duration-150 ease-out active:scale-[0.97] sm:w-14';
  const arrowLink = `${end} border-border hover:bg-surface focus-visible:outline-2 focus-visible:outline-primary`;
  const arrowOff = `${end} border-border/50 text-muted-foreground/40`;

  return (
    <nav aria-label={c.pickMonth} className="flex items-stretch gap-2 rounded-2xl border border-border bg-white/80 p-2">
      {prev ? (
        <Link href={href(prev)} className={arrowLink} aria-label={`${c.prev}: ${monthShort(prev, locale)}`} scroll={false}>
          <ChevronLeft className="h-5 w-5" />
        </Link>
      ) : <span className={arrowOff} aria-hidden><ChevronLeft className="h-5 w-5" /></span>}

      <div className="relative min-w-0 flex-1">
      <span aria-hidden className="pointer-events-none absolute left-0 top-1 z-[5] bg-linear-to-r from-white from-70% to-white/0 pl-1 pr-5 text-base font-medium text-charcoal sm:text-lg">
        {edge.year}
      </span>
      <div ref={scroller} onScroll={onScroll} className="relative overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        <ol className="flex h-28 items-end px-6 pb-3" onMouseLeave={() => setHover(null)}>
          {allMonths.map((m, idx) => {
            const isActive = m === active;
            const missing = !have.has(m);
            const distance = hover === null ? null : Math.abs(idx - hover);
            const isJan = m.slice(5, 7) === '01';
            // Hidden once it slides under the pinned year at the left edge (which then shows it).
            const underPin = PAD + idx * edge.tick + edge.tick / 2 - edge.scrollLeft < PIN;
            const showYear = isJan && !underPin && (hover === null || Math.abs(idx - hover) > 2);
            return (
              <li
                key={m}
                className="relative flex h-full w-7 shrink-0 justify-center sm:w-9"
                onMouseEnter={() => { setHover(idx); if (!missing) router.prefetch(href(m)); }}
                onTouchStart={() => { if (!missing) router.prefetch(href(m)); }}
              >
                {showYear && (
                  <span className="pointer-events-none absolute top-1 left-1/2 -translate-x-1/2 text-base font-medium text-charcoal sm:text-lg">
                    {m.slice(0, 4)}
                  </span>
                )}
                {hover === idx && (
                  <span className="pointer-events-none absolute top-0 left-1/2 z-10 -translate-x-1/2 whitespace-nowrap rounded-full bg-charcoal px-3.5 py-1 text-sm text-white shadow-[0_6px_18px_rgba(0,0,0,0.2)] sm:px-4 sm:text-base">
                    {pillMonth(m)} <span className="text-white/50">{m.slice(0, 4)}</span>
                    {missing && <span className="ml-1.5 text-white/50">· {c.missingMonth}</span>}
                  </span>
                )}
                {missing ? (
                  <span
                    title={`${monthShort(m, locale)}: ${c.missingMonth}`}
                    className="flex h-full w-full items-end justify-center"
                  >
                    <span aria-hidden className="block h-12 w-px border-l border-dashed border-charcoal/25" />
                  </span>
                ) : (
                <Link
                  ref={isActive ? activeRef : undefined}
                  href={href(m)}
                  // ~24 KB per month: prefetch on hover/touch, not every visible tick
                  prefetch={false}
                  scroll={false}
                  aria-current={isActive ? 'page' : undefined}
                  aria-label={monthShort(m, locale)}
                  onFocus={() => { setHover(idx); router.prefetch(href(m)); }}
                  onBlur={() => setHover(null)}
                  className="flex h-full w-full items-end justify-center outline-none"
                >
                  <span
                    aria-hidden
                    className={`block rounded-full transition-[height,width,background-color] duration-150 ${
                      isActive ? 'h-[3.75rem] w-[3px] bg-charcoal' : tone(distance)
                    }`}
                  />
                </Link>
                )}
              </li>
            );
          })}
        </ol>
      </div>
      </div>

      {next ? (
        <Link href={href(next)} className={arrowLink} aria-label={`${c.next}: ${monthShort(next, locale)}`} scroll={false}>
          <ChevronRight className="h-5 w-5" />
        </Link>
      ) : <span className={arrowOff} aria-hidden><ChevronRight className="h-5 w-5" /></span>}
    </nav>
  );
}
