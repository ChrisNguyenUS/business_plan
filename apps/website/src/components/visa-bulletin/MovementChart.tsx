// 12 bars, one per month: up = cut-off advanced, down = retrogressed, flat = no change.
import type { Locale } from '@/lib/i18n/config';
import type { Move } from '@/lib/visa-bulletin/history';
import { CHECK_COPY, monthShort } from '@/lib/visa-bulletin/copy';

const W = 600;
const H = 180;
const BASE = 150;
const TOP = 16;

function daysText(days: number, locale: Locale): string {
  const abs = Math.abs(days);
  const m = Math.floor(abs / 30.44);
  const d = Math.round(abs - m * 30.44);
  const sign = days > 0 ? '+' : '−';
  if (locale === 'vi') return `${sign}${m ? `${m} tháng ` : ''}${d ? `${d} ngày` : ''}`.trim();
  return `${sign}${m ? `${m}mo ` : ''}${d ? `${d}d` : ''}`.trim();
}

export default function MovementChart({ moves, locale }: { moves: Move[]; locale: Locale }) {
  const c = CHECK_COPY[locale];
  const n = Math.max(moves.length, 1);
  const slot = W / n;
  const barW = Math.min(28, slot * 0.55);
  const max = Math.max(30, ...moves.map((m) => Math.abs(m.days ?? 0)));
  const scale = (BASE - TOP) / max;

  return (
    <svg viewBox={`0 0 ${W} ${H + 24}`} className="h-auto w-full" role="img" aria-label={c.movementTitle}>
      <line x1={0} x2={W} y1={BASE} y2={BASE} className="stroke-border" strokeWidth={1} />
      {moves.map((m, i) => {
        const x = i * slot + slot / 2;
        const [, mm] = m.month.split('-').map(Number);
        const label = locale === 'vi' ? `T${mm}` : monthShort(m.month, locale).slice(0, 3);
        let text: string;
        let bar: React.ReactNode;
        if (m.days !== null && m.days !== 0) {
          const h = Math.max(4, Math.abs(m.days) * scale);
          const up = m.days > 0;
          text = daysText(m.days, locale);
          bar = <rect x={x - barW / 2} y={BASE - h} width={barW} height={h} rx={barW / 2.5} className={up ? 'fill-primary/80' : 'fill-red-500/80'} />;
        } else if (m.direction === 'to_current' || m.direction === 'from_current' || m.direction === 'to_unavailable' || m.direction === 'from_unavailable') {
          text = m.direction.replace('_', ' ');
          const up = m.direction === 'to_current' || m.direction === 'from_unavailable';
          bar = <circle cx={x} cy={BASE - 10} r={6} className={up ? 'fill-primary' : 'fill-red-500'} />;
        } else {
          text = m.direction === 'gap' ? '—' : c.noChange;
          bar = <rect x={x - barW / 2} y={BASE - 2} width={barW} height={2} rx={1} className="fill-muted-foreground/40" />;
        }
        return (
          <g key={m.month}>
            <title>{`${monthShort(m.month, locale)}: ${text}`}</title>
            <rect x={x - slot / 2} y={0} width={slot} height={H} fill="transparent" />
            {bar}
            <text x={x} y={H + 14} textAnchor="middle" className="fill-muted-foreground text-[13px]">{label}</text>
          </g>
        );
      })}
    </svg>
  );
}
