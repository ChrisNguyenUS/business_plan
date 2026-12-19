import Link from 'next/link'
import type { LucideIcon } from 'lucide-react'
import { MessagesSquare, CircleSlash, Filter, Hourglass, Megaphone, MessageSquareText, PhoneCall, Target, Trophy, UserRound, Users } from 'lucide-react'
import { Card, CardEmpty } from '@/components/overview/Card'
import { listHref, num } from '@/components/overview/links'
import type { CloseSummary, FunnelRow, GroupRow, ReasonKey, SourceKey } from '@/lib/crm/reports/metrics'
import type { ChatReport } from '@/lib/crm/reports/chat-metrics'
import { durationParts } from '@/lib/crm/reports/chat-metrics'
import type { Outcome, Topic } from '@/lib/crm/stages'
import { vi } from '@/i18n/vi'

const r = vi.reports
const pct = (n: number | null) => (n === null ? r.none : `${n}%`)

function Bar({ value, tone = 'bg-brand-500' }: { value: number | null; tone?: string }) {
  return (
    <span className="h-2 overflow-hidden rounded-full bg-neutral-100" aria-hidden>
      <span className={`block h-full rounded-full ${tone}`} style={{ width: `${value ?? 0}%` }} />
    </span>
  )
}

function Kpi({ icon: Icon, label, value, hint }: { icon: LucideIcon; label: string; value: string; hint: string }) {
  return (
    <div className="flex min-w-0 flex-col gap-2 rounded-xl border border-neutral-200 bg-white p-4 shadow-[0_1px_2px_rgb(0_0_0/0.03)]">
      <div className="flex items-center gap-2 text-sm text-neutral-600">
        <span className="flex size-8 items-center justify-center rounded-[10px] bg-brand-50 text-brand-600"><Icon className="size-4" aria-hidden /></span>
        {label}
      </div>
      <p className="text-2xl font-semibold tabular-nums text-neutral-900">{value}</p>
      <p className="text-xs text-neutral-500">{hint}</p>
    </div>
  )
}

export function ReportKpis({ s }: { s: CloseSummary }) {
  return (
    <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
      <Kpi icon={Users} label={r.kpiCohort} value={num(s.total)} hint={r.kpiCohortHint(num(s.open))} />
      <Kpi icon={Target} label={r.kpiCloseRate} value={pct(s.closeRate)} hint={r.kpiCloseHint(num(s.signed), num(s.total))} />
      <Kpi icon={Trophy} label={r.kpiWinRate} value={pct(s.winRate)} hint={r.kpiWinHint(num(s.signed), num(s.lost))} />
      <Kpi icon={Hourglass} label={r.kpiDays} value={s.medianDaysToSign === null ? r.none : r.days(s.medianDaysToSign)} hint={r.kpiDaysHint} />
    </div>
  )
}

export function FunnelCard({ rows }: { rows: FunnelRow[] }) {
  const empty = rows[0]?.reached === 0
  return (
    <Card icon={Filter} title={r.funnelTitle} hint={r.funnelHint}>
      {empty ? <CardEmpty text={r.empty} /> : (
        <ul className="flex flex-col gap-1">
          {rows.map((row) => (
            <li key={row.stage} className="grid min-h-10 grid-cols-[7.5rem_1fr_2.5rem_5.5rem] items-center gap-3 px-2 text-sm">
              <span className="truncate text-neutral-800">{vi.stage[row.stage]}</span>
              <Bar value={row.ofTotal} tone={row.stage === 'signed' ? 'bg-charcoal' : 'bg-brand-500'} />
              <span className="text-right font-medium tabular-nums text-neutral-900">{num(row.reached)}</span>
              <span className="text-right text-xs tabular-nums text-neutral-500" title={r.ofPrev}>{row.ofPrev === null ? '' : `${pct(row.ofPrev)} ↓`}</span>
            </li>
          ))}
        </ul>
      )}
    </Card>
  )
}

function GroupTable<K extends string>({ icon, title, rows, label, href }: { icon: LucideIcon; title: string; rows: GroupRow<K>[]; label: (k: K) => string; href?: (k: K) => string }) {
  const c = r.cols
  return (
    <Card icon={icon} title={title}>
      {rows.length === 0 ? <CardEmpty text={r.empty} /> : (
        <div className="-mx-4 overflow-x-auto md:-mx-5">
          <table className="w-full min-w-[30rem] text-sm">
            <thead>
              <tr className="border-b border-neutral-100 text-left text-xs text-neutral-500">
                <th className="px-4 py-2 font-medium md:px-5">{c.name}</th>
                <th className="px-2 py-2 text-right font-medium">{c.total}</th>
                <th className="px-2 py-2 text-right font-medium">{c.open}</th>
                <th className="px-2 py-2 text-right font-medium">{c.signed}</th>
                <th className="px-2 py-2 text-right font-medium">{c.lost}</th>
                <th className="w-36 px-4 py-2 text-right font-medium md:px-5">{c.rate}</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.key} className="border-b border-neutral-50 last:border-0">
                  <td className="px-4 py-2.5 md:px-5">
                    {href ? <Link href={href(row.key)} className="font-medium text-neutral-900 hover:text-brand-700 hover:underline">{label(row.key)}</Link> : <span className="font-medium text-neutral-900">{label(row.key)}</span>}
                  </td>
                  <td className="px-2 py-2.5 text-right tabular-nums">{num(row.total)}</td>
                  <td className="px-2 py-2.5 text-right tabular-nums text-neutral-600">{num(row.open)}</td>
                  <td className="px-2 py-2.5 text-right tabular-nums">{num(row.signed)}</td>
                  <td className="px-2 py-2.5 text-right tabular-nums text-neutral-600">{num(row.lost)}</td>
                  <td className="px-4 py-2.5 md:px-5">
                    <span className="grid grid-cols-[1fr_2.5rem] items-center gap-2"><Bar value={row.closeRate} /><span className="text-right font-medium tabular-nums">{pct(row.closeRate)}</span></span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Card>
  )
}

export function SourceTable({ rows, from, to }: { rows: GroupRow<SourceKey>[]; from: string; to: string }) {
  return (
    <GroupTable icon={Megaphone} title={r.sourceTitle} rows={rows}
      label={(k) => (k === 'unknown' ? vi.overview.unknownSource : vi.source[k])}
      href={(k) => (k === 'unknown' ? listHref({ from, to }) : listHref({ source: k, from, to }))} />
  )
}

export function OwnerTable({ rows, names }: { rows: GroupRow<string>[]; names: Record<string, string> }) {
  return <GroupTable icon={UserRound} title={r.ownerTitle} rows={rows} label={(k) => (k === 'unassigned' ? r.unassigned : names[k] ?? vi.team.unknown)} />
}

function CountList<K extends string>({ rows, label, total, tone }: { rows: { key: K; count: number }[]; label: (k: K) => string; total: number; tone: string }) {
  return (
    <ul className="flex flex-col gap-1">
      {rows.map((row) => {
        const share = total ? Math.round((row.count / total) * 100) : 0
        return (
          <li key={row.key} className="grid min-h-9 grid-cols-[minmax(7rem,10rem)_1fr_2.5rem_2.5rem] items-center gap-3 px-2 text-sm">
            <span className="truncate text-neutral-800">{label(row.key)}</span>
            <Bar value={share} tone={tone} />
            <span className="text-right font-medium tabular-nums">{num(row.count)}</span>
            <span className="text-right text-xs tabular-nums text-neutral-500">{share}%</span>
          </li>
        )
      })}
    </ul>
  )
}

export function LostCard({ data }: { data: { rows: { reason: ReasonKey; count: number }[]; total: number } }) {
  return (
    <Card icon={CircleSlash} title={r.lostTitle} hint={r.lostHint(num(data.total))}>
      {data.total === 0 ? <CardEmpty text={r.empty} /> : (
        <CountList rows={data.rows.map((x) => ({ key: x.reason, count: x.count }))} total={data.total} tone="bg-red-400"
          label={(k) => (k === 'unknown' ? r.unknownReason : vi.lostReason[k])} />
      )}
    </Card>
  )
}

export function TopicsCard({ data }: { data: { rows: { topic: Topic; count: number }[]; conversations: number; labelled: number } }) {
  return (
    <Card icon={MessageSquareText} title={r.topicsTitle} hint={r.topicsHint(num(data.labelled), num(data.conversations))}>
      {data.labelled === 0 ? <CardEmpty text={r.empty} /> : (
        <CountList rows={data.rows.map((x) => ({ key: x.topic, count: x.count }))} total={data.labelled} tone="bg-brand-500" label={(k) => vi.topic[k]} />
      )}
    </Card>
  )
}

export function OutcomesCard({ data }: { data: { rows: { outcome: Outcome; count: number }[]; total: number; reachRate: number | null } }) {
  return (
    <Card icon={PhoneCall} title={r.outcomesTitle} hint={r.outcomesHint(pct(data.reachRate))}>
      {data.total === 0 ? <CardEmpty text={r.empty} /> : (
        <CountList rows={data.rows.map((x) => ({ key: x.outcome, count: x.count }))} total={data.total} tone="bg-sky-400" label={(k) => vi.outcome[k]} />
      )}
    </Card>
  )
}

const cr = r.chat
function waitText(ms: number | null): string {
  if (ms === null) return r.none
  const d = durationParts(ms)
  return d.unit === 'minutes' ? cr.minutes(d.n) : d.unit === 'hours' ? cr.hours(d.n, d.rest) : cr.days(d.n)
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex min-w-0 flex-col gap-1 rounded-lg bg-neutral-50 px-3 py-2.5">
      <span className="text-xs text-neutral-500">{label}</span>
      <span className="text-xl font-semibold tabular-nums text-neutral-900">{value}</span>
    </div>
  )
}

/** Chat numbers: volume, response time, and (admin overview) replies per staff. `names`: id -> shown name. */
export function ChatReportCard({ data, newFromChat, names, scoped, failed, truncated }: { data: ChatReport; newFromChat: number; names: Record<string, string>; scoped: boolean; failed: boolean; truncated: boolean }) {
  const res = data.response
  const empty = data.customer + data.staff + data.bot === 0
  return (
    <Card icon={MessagesSquare} title={cr.title} hint={scoped ? cr.hintStaffFilter : cr.hint}>
      {failed ? <CardEmpty text={cr.loadFailed} /> : (
        <div className="flex flex-col gap-4">
          {truncated && <p className="rounded-lg bg-amber-50 p-3 text-sm text-amber-900">{cr.truncated}</p>}
          {empty && newFromChat === 0 ? <CardEmpty text={cr.empty} /> : (
            <>
              <div className="grid grid-cols-2 gap-2 md:grid-cols-5">
                <Stat label={cr.customer} value={num(data.customer)} />
                <Stat label={cr.staff} value={num(data.staff)} />
                <Stat label={cr.bot} value={num(data.bot)} />
                <Stat label={cr.conversations} value={num(data.conversations)} />
                <Stat label={cr.newFromChat} value={num(newFromChat)} />
              </div>
              <div>
                <h3 className="text-sm font-medium text-neutral-900">{cr.responseTitle}</h3>
                <p className="mb-2 text-xs text-neutral-500">{cr.responseHint}</p>
                <div className="grid grid-cols-2 gap-2 md:grid-cols-4">
                  <Stat label={cr.median} value={waitText(res.medianMs)} />
                  <Stat label={cr.within1h} value={pct(res.within1h)} />
                  <Stat label={cr.within24h} value={pct(res.within24h)} />
                  <Stat label={cr.unanswered} value={num(res.unanswered)} />
                </div>
                <p className="mt-1.5 text-xs text-neutral-500">{cr.runs(num(res.runs))}</p>
              </div>
              {data.perStaff.length > 0 && (
                <div className="-mx-4 overflow-x-auto md:-mx-5">
                  <table className="w-full min-w-[24rem] text-sm">
                    <caption className="px-4 pb-1 text-left text-sm font-medium text-neutral-900 md:px-5">{cr.perStaffTitle}</caption>
                    <thead>
                      <tr className="border-b border-neutral-100 text-left text-xs text-neutral-500">
                        <th className="px-4 py-2 font-medium md:px-5">{r.cols.name}</th>
                        <th className="px-2 py-2 text-right font-medium">{cr.replies}</th>
                        <th className="px-4 py-2 text-right font-medium md:px-5">{cr.failed}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {data.perStaff.map((row) => (
                        <tr key={row.id ?? 'other'} className="border-b border-neutral-50 last:border-0">
                          <td className="px-4 py-2 md:px-5">{row.id === null ? cr.otherStaff : names[row.id] ?? vi.team.unknown}</td>
                          <td className="px-2 py-2 text-right tabular-nums">{num(row.replies)}</td>
                          <td className="px-4 py-2 text-right tabular-nums md:px-5">{num(row.failed)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </>
          )}
        </div>
      )}
    </Card>
  )
}
