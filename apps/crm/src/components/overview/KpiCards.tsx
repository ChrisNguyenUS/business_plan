import Link from 'next/link'
import type { LucideIcon } from 'lucide-react'
import { ArrowDownRight, ArrowUpRight, Flame, FolderCheck, Layers, UserPlus, UserRoundX, Users } from 'lucide-react'
import { percentChange, type Compared, type Kpis } from '@/lib/crm/overview/metrics'
import type { DateRange } from '@/lib/crm/overview/range'
import { listHref, num } from './links'
import { vi } from '@/i18n/vi'

function Change({ c }: { c: Compared }) {
  const pct = percentChange(c)
  if (pct === null) return <span className="text-neutral-400">{vi.overview.noCompare}</span>
  const up = pct >= 0
  const Icon = up ? ArrowUpRight : ArrowDownRight
  return (
    <span>
      <span className={`inline-flex items-center font-medium ${up ? 'text-emerald-600' : 'text-red-600'}`}>
        <Icon className="size-3.5" aria-hidden />{up ? '+' : ''}{pct}%
      </span>{' '}
      <span className="text-neutral-500">{vi.overview.vsPrev}</span>
    </span>
  )
}

function Kpi({ href, icon: Icon, tone, label, value, sub }: { href: string; icon: LucideIcon; tone: string; label: string; value: number; sub: React.ReactNode }) {
  return (
    <Link href={href} className="group flex min-w-0 flex-col gap-2 rounded-xl border border-neutral-200 bg-white p-4 shadow-[0_1px_2px_rgb(0_0_0/0.03)] transition-colors hover:border-violet-200 hover:bg-violet-50/30 focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-violet-500/30">
      <span className="flex items-center gap-2.5">
        <span className={`flex size-9 shrink-0 items-center justify-center rounded-[10px] ${tone}`}><Icon className="size-[18px]" aria-hidden /></span>
        <span className="text-sm font-medium leading-tight text-neutral-700">{label}</span>
      </span>
      <span className="text-2xl font-semibold tabular-nums tracking-tight text-neutral-900">{num(value)}</span>
      <span className="text-xs">{sub}</span>
    </Link>
  )
}

export function KpiCards({ kpis, range, scope }: { kpis: Kpis; range: DateRange; scope: string | null }) {
  const o = vi.overview
  const now = <span className="text-neutral-400">{o.now}</span>
  return (
    <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
      <Kpi href={listHref({ owner: scope })} icon={Users} tone="bg-violet-50 text-violet-700" label={o.kpiTotal} value={kpis.total.value} sub={<Change c={kpis.total} />} />
      <Kpi href={listHref({ owner: scope, from: range.from, to: range.to })} icon={UserPlus} tone="bg-violet-50 text-violet-700" label={o.kpiNew} value={kpis.newCount.value} sub={<Change c={kpis.newCount} />} />
      <Kpi href={listHref({ owner: scope, stage: 'consulting' })} icon={Layers} tone="bg-violet-50 text-violet-700" label={o.kpiConsulting} value={kpis.consulting} sub={now} />
      <Kpi href={listHref({ owner: scope, stage: 'hot' })} icon={Flame} tone="bg-orange-50 text-orange-700" label={o.kpiHot} value={kpis.hot} sub={now} />
      <Kpi href={listHref({ owner: scope, stage: 'signed' })} icon={FolderCheck} tone="bg-teal-50 text-teal-700" label={o.kpiEb3} value={kpis.eb3.value}
        sub={<span className="text-neutral-500">{o.sinceStart(kpis.eb3.inPeriod)}</span>} />
      <Kpi href={listHref({ owner: 'none' })} icon={UserRoundX} tone="bg-neutral-100 text-neutral-600" label={o.kpiUnassigned} value={kpis.unassigned}
        sub={<span className="text-neutral-400">{o.wholeCrm}</span>} />
    </div>
  )
}
