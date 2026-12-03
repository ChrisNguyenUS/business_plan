// Bars: PWD requests for PERM still pending per filing month. Inline SVG, no chart library.
import type { Locale } from '@/lib/i18n/config';
import { monthLabel } from '@/lib/dol-times/format';
import type { BacklogRow } from '@/lib/dol-times/types';

const W = 440;
const H = 200;
const PAD_TOP = 28;
const PAD_BOTTOM = 36;

export default function BacklogChart({ rows, locale, title, unit }: { rows: BacklogRow[]; locale: Locale; title: string; unit: string }) {
  if (!rows.length) return null;
  const max = Math.max(...rows.map((r) => r.remaining), 1);
  const slot = W / rows.length;
  const barW = Math.min(44, slot * 0.62);
  const num = (n: number) => n.toLocaleString(locale === 'vi' ? 'vi-VN' : 'en-US');
  const short = (ym: string) => {
    const [y, m] = ym.split('-').map(Number);
    return locale === 'vi' ? `T${m}/${String(y).slice(2)}` : `${['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][m - 1]} ${String(y).slice(2)}`;
  };
  const summary = rows.map((r) => `${monthLabel(r.month, locale)}: ${num(r.remaining)} ${unit}`).join('; ');

  return (
    <figure className="mt-8 max-w-xl">
      <figcaption className="mb-3 text-sm font-semibold text-charcoal">{title}</figcaption>
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`${title}. ${summary}`} className="h-auto w-full">
        <line x1="0" x2={W} y1={H - PAD_BOTTOM} y2={H - PAD_BOTTOM} className="stroke-border" strokeWidth="1" />
        {rows.map((r, i) => {
          const h = ((H - PAD_TOP - PAD_BOTTOM) * r.remaining) / max;
          const x = i * slot + (slot - barW) / 2;
          const y = H - PAD_BOTTOM - h;
          return (
            <g key={r.month}>
              <title>{`${monthLabel(r.month, locale)} · ${num(r.remaining)} ${unit}`}</title>
              <rect x={x} y={y} width={barW} height={Math.max(h, 1)} rx="4" className="fill-primary/80" />
              <text x={x + barW / 2} y={y - 8} textAnchor="middle"
                className="fill-charcoal text-[14px] [font-family:var(--font-jetbrains),ui-monospace,monospace]">{num(r.remaining)}</text>
              <text x={x + barW / 2} y={H - PAD_BOTTOM + 22} textAnchor="middle" className="fill-muted-foreground text-[14px]">{short(r.month)}</text>
            </g>
          );
        })}
      </svg>
    </figure>
  );
}
