'use client'

import Link from 'next/link'
import { useState } from 'react'
import { ArrowRight, ChevronDown, TriangleAlert } from 'lucide-react'
import type { AttentionRow } from '@/lib/crm/overview/metrics'
import { OPEN_STAGES, type OpenStage } from '@/lib/crm/stages'
import { formatDate } from '@/lib/crm/tz'
import { nameOf } from '@/lib/crm/team'
import { Avatar } from '@/components/prospects/Avatar'
import { StagePill } from '@/components/prospects/StagePill'
import { RowActions } from '@/components/prospects/RowActions'
import { FollowUpChip } from '@/components/followup/FollowUpChip'
import { useTimeZone } from '@/components/time/TimeZoneContext'
import { listHref, num } from './links'
import { vi } from '@/i18n/vi'

const SHOWN = 6

function DaysBadge({ days }: { days: number | null }) {
  const t = vi.overview.attention
  if (days === null) return <span className="inline-flex whitespace-nowrap rounded-md bg-neutral-100 px-2 py-1 text-xs font-medium text-neutral-600">{t.never}</span>
  const cls = days > 10 ? 'bg-red-50 text-red-700 ring-red-100' : 'bg-orange-50 text-orange-700 ring-orange-100'
  return <span className={`inline-flex whitespace-nowrap rounded-md px-2 py-1 text-xs font-semibold tabular-nums ring-1 ring-inset ${cls}`}>{t.days(days)}</span>
}

/**
 * Customers to call first: 8+ days since the last completed contact (oldest first, red over 10 days),
 * and the never-contacted ones as their own tab. The next follow-up is only shown, it never moves anyone.
 */
export function AttentionCard({ stale, never, names, scope }: { stale: AttentionRow[]; never: AttentionRow[]; names: Record<string, string>; scope: string | null }) {
  const tz = useTimeZone()
  const t = vi.overview.attention
  const [tab, setTab] = useState<'stale' | 'never'>(stale.length === 0 && never.length > 0 ? 'never' : 'stale')
  const [stage, setStage] = useState<OpenStage | ''>('')
  const cold = stale.filter((r) => (r.days ?? 0) > 10).length
  const rows = (tab === 'stale' ? stale : never).filter((r) => !stage || r.stage === stage)
  const viewAll = listHref({ owner: scope, follow: tab === 'stale' ? 'cold' : 'never', stage: stage || undefined })

  const tabBtn = (key: 'stale' | 'never', label: string, count: number) => (
    <button type="button" role="tab" aria-selected={tab === key} onClick={() => setTab(key)}
      className={`min-h-9 rounded-lg px-3 text-sm font-medium ${tab === key ? 'bg-white text-neutral-900 shadow-sm ring-1 ring-neutral-200' : 'text-neutral-600 hover:text-neutral-900'}`}>
      {label} <span className="tabular-nums text-neutral-500">({num(count)})</span>
    </button>
  )

  return (
    <section className="flex min-w-0 flex-col overflow-hidden rounded-xl border border-red-200 bg-white shadow-[0_1px_2px_rgb(0_0_0/0.03)]">
      <header className="flex flex-wrap items-start justify-between gap-2 border-b border-red-100 bg-red-50/60 px-4 py-3 md:px-5">
        <div className="flex min-w-0 items-center gap-2.5">
          <span className="flex size-8 shrink-0 items-center justify-center rounded-[10px] bg-red-100 text-red-600"><TriangleAlert className="size-4" aria-hidden /></span>
          <div className="min-w-0">
            <h2 className="text-[15px] font-semibold text-red-800">{t.title}</h2>
            <p className="text-xs text-red-900/70">{t.hint(num(cold), num(stale.length - cold), num(never.length))}</p>
          </div>
        </div>
        <Link href={viewAll} className="inline-flex min-h-9 items-center gap-1 text-sm font-medium text-brand-700 hover:text-brand-800">
          {tab === 'stale' ? t.viewAllCold : t.viewAllNever} <ArrowRight className="size-4" aria-hidden />
        </Link>
      </header>

      <div className="flex flex-wrap items-center justify-between gap-2 px-4 pt-3 md:px-5">
        <div role="tablist" aria-label={t.title} className="flex rounded-[10px] bg-neutral-100 p-0.5">
          {tabBtn('stale', t.tabStale, stale.length)}
          {tabBtn('never', t.tabNever, never.length)}
        </div>
        <label className="relative">
          <span className="sr-only">{t.stageFilter}</span>
          <select value={stage} onChange={(e) => setStage(e.target.value as OpenStage | '')}
            className="h-9 appearance-none rounded-lg border border-neutral-200 bg-white pl-3 pr-8 text-sm text-neutral-700 hover:border-neutral-300">
            <option value="">{t.allStages}</option>
            {OPEN_STAGES.map((s) => <option key={s} value={s}>{vi.stage[s]}</option>)}
          </select>
          <ChevronDown className="pointer-events-none absolute right-2.5 top-1/2 size-4 -translate-y-1/2 text-neutral-400" aria-hidden />
        </label>
      </div>

      {rows.length === 0 ? (
        <p className="m-4 rounded-lg bg-neutral-50 px-4 py-8 text-center text-sm text-neutral-500 md:m-5">{tab === 'stale' ? t.emptyStale : t.emptyNever}</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="mt-2 w-full min-w-[800px] table-fixed text-sm">
            <thead className="whitespace-nowrap border-y border-neutral-200 bg-neutral-50/80 text-left text-xs text-neutral-500">
              <tr>
                <th scope="col" className="w-[22%] py-2.5 pl-4 pr-3 font-medium md:pl-5">{t.cols.name}</th>
                <th scope="col" className="w-[160px] px-2.5 py-2.5 font-medium">{t.cols.stage}</th>
                <th scope="col" aria-sort="ascending" className="w-[14%] px-2.5 py-2.5 font-medium">{t.cols.last}</th>
                <th scope="col" className="truncate px-2.5 py-2.5 font-medium" title={t.cols.next}>{t.cols.next}</th>
                <th scope="col" className="w-[13%] px-2.5 py-2.5 font-medium">{t.cols.owner}</th>
                <th scope="col" className="w-[150px] py-2.5 pl-3 pr-4 text-right font-medium md:pr-5">{t.cols.actions}</th>
              </tr>
            </thead>
            <tbody>
              {rows.slice(0, SHOWN).map((r) => {
                const owner = nameOf(names, r.owner_id)
                return (
                  <tr key={r.id} className={`h-16 border-b border-neutral-100 last:border-0 hover:bg-neutral-50/70 ${(r.days ?? 0) > 10 ? 'bg-red-50/30' : ''}`}>
                    <td className="py-2 pl-4 pr-3 md:pl-5">
                      <Link href={`/prospects/${r.id}`} className="flex min-w-0 items-center gap-2.5 font-medium text-neutral-900 hover:text-brand-700">
                        <Avatar name={r.full_name} size="md" /><span className="truncate">{r.full_name}</span>
                      </Link>
                    </td>
                    <td className="px-2.5 py-2"><StagePill stage={r.stage} /></td>
                    <td className="px-2.5 py-2">
                      <span className="flex flex-col items-start gap-0.5">
                        <DaysBadge days={r.days} />
                        {r.last_contacted_at && <span className="text-[11px] tabular-nums text-neutral-500">{formatDate(r.last_contacted_at, tz)}</span>}
                      </span>
                    </td>
                    <td className="px-2.5 py-2">{r.scheduled ? <FollowUpChip view={r.follow} /> : <span className="whitespace-nowrap text-xs text-neutral-400">{t.noNext}</span>}</td>
                    <td className="truncate px-2.5 py-2 text-neutral-700">{owner ?? <span className="text-neutral-400">{vi.team.unassigned}</span>}</td>
                    <td className="py-2 pl-3 pr-4 md:pr-5"><RowActions id={r.id} name={r.full_name} phone={r.phone} /></td>
                  </tr>
                )
              })}
            </tbody>
          </table>
          {rows.length > SHOWN && (
            <p className="border-t border-neutral-100 px-4 py-2.5 text-xs text-neutral-500 md:px-5">
              {t.more(num(rows.length - SHOWN))} <Link href={viewAll} className="font-medium text-brand-700 hover:underline">{t.seeList}</Link>
            </p>
          )}
        </div>
      )}
    </section>
  )
}
