import Link from 'next/link'
import type { LucideIcon } from 'lucide-react'
import { ArrowDownRight, ArrowUpRight, BadgeCheck, Flame, Layers, Snowflake, UserPlus, Users } from 'lucide-react'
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

function Kpi({ href, icon: Icon, tone, label, desc, value, sub, alert = false }: { href: string; icon: LucideIcon; tone: string; label: string; desc: string; value: number; sub: React.ReactNode; alert?: boolean }) {
  return (
    <Link href={href} title={desc}
      className={`group flex min-w-0 flex-col gap-1.5 rounded-xl border p-4 shadow-[0_1px_2px_rgb(0_0_0/0.03)] transition-colors focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-brand-500/30 ${
        alert ? 'border-red-200 bg-red-50/50 hover:border-red-300 hover:bg-red-50' : 'border-neutral-200 bg-white hover:border-brand-200 hover:bg-brand-50/30'}`}>
      <span className="flex items-center gap-2.5">
        <span className={`flex size-9 shrink-0 items-center justify-center rounded-[10px] ${tone}`}><Icon className="size-[18px]" aria-hidden /></span>
        <span className="min-w-0">
          <span className={`block text-sm font-medium leading-tight ${alert ? 'text-red-800' : 'text-neutral-800'}`}>{label}</span>
          <span className="block truncate text-[11px] leading-tight text-neutral-500">{desc}</span>
        </span>
      </span>
      <span className={`text-2xl font-semibold tabular-nums tracking-tight ${alert ? 'text-red-700' : 'text-neutral-900'}`}>{num(value)}</span>
      <span className="text-xs">{sub}</span>
    </Link>
  )
}

/** Period numbers carry "so với kỳ trước"; snapshot numbers say "Số hiện tại". */
export function KpiCards({ kpis, range, scope }: { kpis: Kpis; range: DateRange; scope: string | null }) {
  const o = vi.overview
  const now = <span className="text-neutral-400">{o.now}</span>
  return (
    <div className="grid grid-cols-2 gap-3 lg:grid-cols-3 2xl:grid-cols-6">
      <Kpi href={listHref({ owner: scope })} icon={Users} tone="bg-brand-50 text-brand-700" label={o.kpiTotal} desc={o.kpiDesc.total} value={kpis.total.value} sub={<Change c={kpis.total} />} />
      <Kpi href={listHref({ owner: scope, from: range.from, to: range.to })} icon={UserPlus} tone="bg-brand-50 text-brand-700" label={o.kpiNew} desc={o.kpiDesc.newCount} value={kpis.newCount.value} sub={<Change c={kpis.newCount} />} />
      <Kpi href={listHref({ owner: scope, stage: 'consulting' })} icon={Layers} tone="bg-brand-50 text-brand-700" label={o.kpiConsulting} desc={o.kpiDesc.consulting} value={kpis.consulting} sub={now} />
      <Kpi href={listHref({ owner: scope, stage: 'hot' })} icon={Flame} tone="bg-orange-50 text-orange-700" label={o.kpiHot} desc={o.kpiDesc.hot} value={kpis.hot} sub={now} />
      <Kpi href={listHref({ owner: scope, stage: 'signed' })} icon={BadgeCheck} tone="bg-charcoal text-white" label={o.kpiSigned} desc={o.kpiDesc.signed} value={kpis.signed.value} sub={<Change c={kpis.signed} />} />
      <Kpi href={listHref({ owner: scope, follow: 'cold' })} icon={Snowflake} tone="bg-red-100 text-red-600" label={o.kpiCold} desc={o.kpiDesc.cold} value={kpis.cold} sub={now} alert={kpis.cold > 0} />
    </div>
  )
}
