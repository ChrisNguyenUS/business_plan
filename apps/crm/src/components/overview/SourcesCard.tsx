import Link from 'next/link'
import { Megaphone } from 'lucide-react'
import type { SourceKey, Sources } from '@/lib/crm/overview/metrics'
import type { DateRange } from '@/lib/crm/overview/range'
import { Card, CardEmpty } from './Card'
import { listHref, num } from './links'
import { vi } from '@/i18n/vi'

// Off the red / amber / green status colours.
const COLOR: Record<SourceKey, string> = {
  fb_ads: '#247a71', tiktok: '#1a1a1a', referral: '#38bdf8', chatbotx: '#7ccbc2', website: '#8e99a4', chris_fb: '#a78bfa', other: '#d4d4d4', unknown: '#e5e5e5',
}

function Donut({ data }: { data: Sources }) {
  const r = 42
  const c = 2 * Math.PI * r
  const segs = data.rows.map((row, i) => {
    const len = (row.count / data.total) * c
    const offset = data.rows.slice(0, i).reduce((sum, r) => sum + (r.count / data.total) * c, 0)
    return { ...row, len, offset }
  })
  return (
    <svg viewBox="0 0 120 120" className="size-36 shrink-0" role="img" aria-label={`${num(data.total)} ${vi.overview.customers}`}>
      <circle cx="60" cy="60" r={r} fill="none" stroke="#f5f5f5" strokeWidth="16" />
      {segs.map(({ source, len, offset }) => (
        <circle key={source} cx="60" cy="60" r={r} fill="none" stroke={COLOR[source]} strokeWidth="16" strokeDasharray={`${len} ${c - len}`} strokeDashoffset={-offset} transform="rotate(-90 60 60)" />
      ))}
      <text x="60" y="58" textAnchor="middle" className="fill-neutral-900 text-[18px] font-semibold">{num(data.total)}</text>
      <text x="60" y="74" textAnchor="middle" className="fill-neutral-500 text-[9px]">{vi.overview.customers}</text>
    </svg>
  )
}

export function SourcesCard({ data, range, scope }: { data: Sources; range: DateRange; scope: string | null }) {
  const o = vi.overview
  return (
    <Card icon={Megaphone} title={o.sourcesTitle} hint={o.sourcesHint}>
      {data.total === 0 ? (
        <CardEmpty text={o.sourcesEmpty} />
      ) : (
        <div className="flex flex-col items-center gap-4 sm:flex-row">
          <Donut data={data} />
          <ul className="flex w-full min-w-0 flex-col">
            {data.rows.map(({ source, count }) => {
              const label = source === 'unknown' ? o.unknownSource : vi.source[source]
              const row = (
                <>
                  <span className="flex min-w-0 items-center gap-2 truncate text-neutral-800"><span className="size-2.5 shrink-0 rounded-full" style={{ background: COLOR[source] }} aria-hidden />{label}</span>
                  <span className="text-right font-medium tabular-nums">{num(count)}</span>
                  <span className="text-right text-xs tabular-nums text-neutral-500">{Math.round((count / data.total) * 100)}%</span>
                </>
              )
              const cls = 'grid min-h-9 grid-cols-[1fr_2.5rem_2.5rem] items-center gap-2 rounded-lg px-2 text-sm'
              return (
                <li key={source}>
                  {source === 'unknown'
                    ? <div className={cls}>{row}</div>
                    : <Link href={listHref({ owner: scope, source, from: range.from, to: range.to })} className={`${cls} hover:bg-neutral-50`}>{row}</Link>}
                </li>
              )
            })}
          </ul>
        </div>
      )}
    </Card>
  )
}
