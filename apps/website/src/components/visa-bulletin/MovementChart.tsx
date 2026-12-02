'use client';

// 12 columns, one per month. Bar height = how far the cut-off moved; teal + ↑ when
// it advanced, red + ↓ when it retrogressed, a flat dash when it stood still.
// Hover (or tap / focus) a month to see its exact movement in a tooltip.
import { useState } from 'react';
import { ArrowDown, ArrowUp } from 'lucide-react';
import type { Locale } from '@/lib/i18n/config';
import type { Move } from '@/lib/visa-bulletin/history';
import { CHECK_COPY, monthShort } from '@/lib/visa-bulletin/copy';

const SCALES = [30, 61, 91, 183, 365, 548, 730, 1095, 1461, 1826, 2557, 3652];

/** Days as a short span: "1y 6mo", "6mo 3d", "15d" (en) | "1 năm 6 tháng" (vi). */
function span(days: number, locale: Locale): string {
  let rest = Math.round(Math.abs(days));
  const y = Math.floor(rest / 365.25); rest = Math.round(rest - y * 365.25);
  const m = Math.floor(rest / 30.44); const d = Math.round(rest - m * 30.44);
  const parts = locale === 'vi'
    ? [y && `${y} năm`, m && `${m} tháng`, !y && d && `${d} ngày`]
    : [y && `${y}y`, m && `${m}mo`, !y && d && `${d}d`];
  const out = parts.filter(Boolean).join(' ');
  return out || (locale === 'vi' ? '0 ngày' : '0d');
}

function kind(m: Move): 'up' | 'down' | 'flat' {
  if (m.days !== null && m.days !== 0) return m.days > 0 ? 'up' : 'down';
  if (m.direction === 'to_current' || m.direction === 'from_unavailable') return 'up';
  if (m.direction === 'from_current' || m.direction === 'to_unavailable') return 'down';
  return 'flat';
}

/** Axis labels: one short unit ("1.5y", "4.5mo", "15d" | "1,5 năm", "4,5 tháng", "15 ngày"). */
function tick(days: number, locale: Locale): string {
  const n = (x: number) => (Math.round(x * 10) / 10).toLocaleString(locale === 'vi' ? 'vi-VN' : 'en-US');
  if (days === 0) return locale === 'vi' ? '0' : '0d';
  if (days >= 365) return locale === 'vi' ? `${n(days / 365.25)} năm` : `${n(days / 365.25)}y`;
  if (days >= 30) return locale === 'vi' ? `${n(days / 30.44)} tháng` : `${n(days / 30.44)}mo`;
  return locale === 'vi' ? `${Math.round(days)} ngày` : `${Math.round(days)}d`;
}

export default function MovementChart({ moves, locale }: { moves: Move[]; locale: Locale }) {
  const t = CHECK_COPY[locale];
  const lastMoving = moves.map(kind).lastIndexOf('up') >= 0 || moves.map(kind).lastIndexOf('down') >= 0
    ? Math.max(moves.map(kind).lastIndexOf('up'), moves.map(kind).lastIndexOf('down'))
    : moves.length - 1;
  const [active, setActive] = useState(lastMoving);

  const biggest = Math.max(0, ...moves.map((m) => Math.abs(m.days ?? 0)));
  // Headroom above the tallest bar so its badge and tooltip stay inside the card.
  const top = SCALES.find((s) => s >= biggest * 1.2) ?? Math.ceil((biggest * 1.2) / 365.25) * 365.25;
  const ticks = [4, 3, 2, 1, 0].map((i) => (top * i) / 4);

  const value = (m: Move) => {
    if (m.days !== null && m.days !== 0) return `${m.days > 0 ? '+' : '−'}${span(m.days, locale)}`;
    if (m.direction === 'to_current') return locale === 'vi' ? 'Chuyển sang C' : 'Became current';
    if (m.direction === 'from_current') return locale === 'vi' ? 'Hết C, áp ngày' : 'No longer current';
    if (m.direction === 'to_unavailable') return locale === 'vi' ? 'Tạm ngừng (U)' : 'Unavailable (U)';
    if (m.direction === 'from_unavailable') return locale === 'vi' ? 'Mở lại' : 'Available again';
    return t.noChange.charAt(0).toUpperCase() + t.noChange.slice(1);
  };
  const label = (m: Move) => {
    const [, mm] = m.month.split('-').map(Number);
    return locale === 'vi' ? `T${mm}` : monthShort(m.month, locale).slice(0, 3);
  };

  return (
    <figure aria-label={t.movementTitle} className="select-none pt-24">
      <div className="flex">
        {/* y axis */}
        <div className="relative mr-2 h-52 w-12 shrink-0 text-right text-xs text-muted-foreground sm:h-60 sm:w-16">
          {ticks.map((v, i) => (
            <span key={i} className="absolute right-0 -translate-y-1/2 whitespace-nowrap" style={{ top: `${(i / 4) * 100}%` }}>
              {tick(v, locale)}
            </span>
          ))}
        </div>

        {/* plot */}
        <div className="relative h-52 flex-1 sm:h-60">
          {ticks.map((_, i) => (
            <span key={i} aria-hidden className="absolute inset-x-0 h-px bg-border" style={{ top: `${(i / 4) * 100}%` }} />
          ))}
          <div className="absolute inset-0 flex">
            {moves.map((m, i) => {
              const k = kind(m);
              const pct = m.days ? Math.max(3, (Math.abs(m.days) / top) * 100) : 0;
              const on = i === active;
              const edge = i < 2 ? 'left-0' : i > moves.length - 3 ? 'right-0' : 'left-1/2 -translate-x-1/2';
              return (
                <button
                  key={m.month}
                  type="button"
                  onMouseEnter={() => setActive(i)}
                  onFocus={() => setActive(i)}
                  onClick={() => setActive(i)}
                  aria-label={`${monthShort(m.month, locale)}: ${value(m)}`}
                  className="group relative h-full flex-1 outline-none"
                >
                  {/* bar */}
                  {pct > 0 && (
                    <span
                      aria-hidden
                      className={`absolute bottom-0 left-1/2 w-[46%] max-w-12 -translate-x-1/2 rounded-t-full transition-opacity duration-200 ${k === 'down' ? 'bg-linear-to-t from-red-400/0 to-red-400/70' : 'bg-linear-to-t from-primary/0 to-primary/55'} ${on ? 'opacity-100' : 'opacity-80 group-hover:opacity-100'}`}
                      style={{ height: `${pct}%` }}
                    />
                  )}
                  {k === 'flat' && (
                    <span aria-hidden className="absolute bottom-0 left-1/2 h-[3px] w-[46%] max-w-12 -translate-x-1/2 rounded-full bg-muted-foreground/25" />
                  )}
                  {/* arrow badge on top of the bar */}
                  {k !== 'flat' && (
                    <span
                      aria-hidden
                      className={`absolute left-1/2 flex h-7 w-7 -translate-x-1/2 translate-y-1/2 items-center justify-center rounded-full border bg-white shadow-sm transition-transform duration-200 sm:h-9 sm:w-9 ${on ? 'scale-110 border-charcoal/20 text-charcoal' : 'border-border text-muted-foreground group-hover:scale-105'}`}
                      style={{ bottom: `${pct}%` }}
                    >
                      {k === 'up' ? <ArrowUp className="h-4 w-4" strokeWidth={2.25} /> : <ArrowDown className="h-4 w-4 text-red-600" strokeWidth={2.25} />}
                    </span>
                  )}
                  {/* tooltip */}
                  {on && (
                    <span
                      role="status"
                      className={`pointer-events-none absolute z-10 rounded-2xl bg-charcoal px-4 py-2.5 text-left shadow-[0_10px_30px_rgba(0,0,0,0.25)] ${edge}`}
                      style={{ bottom: `calc(${pct}% + 2.75rem)` }}
                    >
                      <span className="block whitespace-nowrap text-sm text-white/55">{monthShort(m.month, locale)}</span>
                      <span className="block whitespace-nowrap text-lg font-semibold tracking-tight text-white sm:text-xl">{value(m)}</span>
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* x axis */}
      <div className="ml-14 mt-3 flex sm:ml-[4.5rem]">
        {moves.map((m, i) => (
          <span key={m.month} className={`flex-1 text-center text-[11px] transition-colors sm:text-sm ${i === active ? 'font-semibold text-charcoal' : 'text-muted-foreground/70'}`}>
            {label(m)}
          </span>
        ))}
      </div>
    </figure>
  );
}
