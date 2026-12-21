import Link from 'next/link'
import { Flame } from 'lucide-react'
import type { ContactHealth } from '@/lib/crm/overview/metrics'
import { Card, CardEmpty } from './Card'
import { listHref, num } from './links'
import { vi } from '@/i18n/vi'

type Band = keyof Omit<ContactHealth, 'total'>
const BANDS: Band[] = ['active', 'atRisk', 'cold', 'never']
/** Green active · orange at risk · red cold · gray never contacted (same hues as the list's last-contact column). */
export const BAND_COLOR: Record<Band, string> = { active: '#10b981', atRisk: '#f97316', cold: '#ef4444', never: '#d4d4d4' }

function Donut({ h }: { h: ContactHealth }) {
  const r = 42
  const c = 2 * Math.PI * r
  const lens = BANDS.map((b) => (h[b] / h.total) * c)
  return (
    <svg viewBox="0 0 120 120" className="size-36 shrink-0 xl:size-40" role="img" aria-label={vi.overview.health.donut(num(h.total))}>
      <circle cx="60" cy="60" r={r} fill="none" stroke="#f5f5f5" strokeWidth="16" />
      {BANDS.map((b, i) => {
        const offset = lens.slice(0, i).reduce((sum, l) => sum + l, 0)
        return <circle key={b} cx="60" cy="60" r={r} fill="none" stroke={BAND_COLOR[b]} strokeWidth="16" strokeDasharray={`${lens[i]} ${c - lens[i]}`} strokeDashoffset={-offset} transform="rotate(-90 60 60)" />
      })}
      <text x="60" y="58" textAnchor="middle" className="fill-neutral-900 text-[18px] font-semibold">{num(h.total)}</text>
      <text x="60" y="74" textAnchor="middle" className="fill-neutral-500 text-[9px]">{vi.overview.health.openCustomers}</text>
    </svg>
  )
}

/** Snapshot: every open customer in exactly one band, so the four rows add up to the total. */
export function ContactHealthCard({ data, scope }: { data: ContactHealth; scope: string | null }) {
  const t = vi.overview.health
  return (
    <Card icon={Flame} title={t.title} hint={t.hint}>
      {data.total === 0 ? <CardEmpty text={t.empty} /> : (
        <div className="flex flex-1 flex-col items-center justify-center gap-4 sm:flex-row xl:flex-col">
          <Donut h={data} />
          <ul className="flex w-full min-w-0 flex-col">
            {BANDS.map((b) => {
              const row = (
                <>
                  <span className="flex min-w-0 items-center gap-2 text-neutral-800">
                    <span className="size-2.5 shrink-0 rounded-full" style={{ background: BAND_COLOR[b] }} aria-hidden />
                    <span className="min-w-0 leading-tight"><span className="block truncate">{t.band[b]}</span>{t.range[b] && <span className="block text-[11px] text-neutral-500">{t.range[b]}</span>}</span>
                  </span>
                  <span className="text-right font-semibold tabular-nums text-neutral-900">{num(data[b])}</span>
                  <span className="text-right text-xs tabular-nums text-neutral-500">{Math.round((data[b] / data.total) * 100)}%</span>
                </>
              )
              const cls = 'grid min-h-11 grid-cols-[1fr_2.5rem_2.75rem] items-center gap-2 rounded-lg border-b border-neutral-100 px-2 text-sm last:border-0'
              // Same bands as the list's temperature filter: active = 0–7 days (active + attention), atRisk = 8–10 (cooling).
              const href = b === 'active' ? listHref({ owner: scope, temp: 'active,attention' })
                : b === 'atRisk' ? listHref({ owner: scope, temp: 'cooling' })
                : listHref({ owner: scope, follow: b })
              return (
                <li key={b}>
                  <Link href={href} className={`${cls} hover:bg-neutral-50`}>{row}</Link>
                </li>
              )
            })}
          </ul>
        </div>
      )}
    </Card>
  )
}
