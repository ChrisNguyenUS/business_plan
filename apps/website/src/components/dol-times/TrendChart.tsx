// Lines: PERM average processing days (30/90/180) across published months. Hidden under 3 points.
import type { Locale } from '@/lib/i18n/config';
import { monthLabel, ymOf } from '@/lib/dol-times/format';
import type { DolSnapshot } from '@/lib/dol-times/types';

const W = 440;
const H = 200;
const PAD = { top: 16, right: 24, bottom: 32, left: 40 };
const SERIES = [
  { key: 'd30', className: 'stroke-primary' },
  { key: 'd90', className: 'stroke-charcoal/60' },
  { key: 'd180', className: 'stroke-muted-foreground/60 [stroke-dasharray:4_4]' },
] as const;

export default function TrendChart({ history, locale, title, legend }: {
  history: DolSnapshot[];
  locale: Locale;
  title: string;
  legend: Record<'d30' | 'd90' | 'd180', string>;
}) {
  if (history.length < 3) return null;
  const values = history.flatMap((s) => [s.permDays.d30, s.permDays.d90, s.permDays.d180]);
  const lo = Math.floor(Math.min(...values) / 30) * 30;
  const hi = Math.ceil(Math.max(...values) / 30) * 30 || lo + 30;
  const x = (i: number) => PAD.left + (i * (W - PAD.left - PAD.right)) / (history.length - 1);
  const y = (v: number) => PAD.top + ((hi - v) * (H - PAD.top - PAD.bottom)) / Math.max(hi - lo, 1);
  const summary = history.map((s) => `${monthLabel(ymOf(s.permAsOf), locale)}: ${s.permDays.d30}`).join('; ');

  return (
    <figure className="mt-8 max-w-xl">
      <figcaption className="mb-3 text-sm font-semibold text-charcoal">{title}</figcaption>
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`${title}. ${summary}`} className="h-auto w-full">
        {[lo, hi].map((v) => (
          <g key={v}>
            <line x1={PAD.left} x2={W - PAD.right} y1={y(v)} y2={y(v)} className="stroke-border" strokeWidth="1" />
            <text x={PAD.left - 8} y={y(v) + 4} textAnchor="end" className="fill-muted-foreground text-[13px]">{v}</text>
          </g>
        ))}
        {SERIES.map((s) => (
          <polyline key={s.key} fill="none" strokeWidth="2" className={s.className}
            points={history.map((h, i) => `${x(i)},${y(h.permDays[s.key])}`).join(' ')} />
        ))}
        {history.map((h, i) => (
          <text key={h.permAsOf} x={x(i)} y={H - 10} textAnchor="middle" className="fill-muted-foreground text-[13px]">
            {monthLabel(ymOf(h.permAsOf), locale)}
          </text>
        ))}
      </svg>
      <ul className="mt-2 flex flex-wrap gap-4 text-xs text-muted-foreground">
        {SERIES.map((s) => (
          <li key={s.key} className="flex items-center gap-2">
            <svg width="20" height="6" aria-hidden><line x1="0" x2="20" y1="3" y2="3" strokeWidth="2" className={s.className} /></svg>
            {legend[s.key]}
          </li>
        ))}
      </ul>
    </figure>
  );
}
