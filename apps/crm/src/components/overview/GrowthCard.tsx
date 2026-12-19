'use client'

import { useEffect, useRef, useState } from 'react'
import { TrendingUp } from 'lucide-react'
import { percentChange, type Compared, type GrowthPoint, type GrowthUnit } from '@/lib/crm/overview/metrics'
import { Card, CardEmpty } from './Card'
import { num } from './links'
import { vi } from '@/i18n/vi'

const H = 220
const PAD = { l: 32, r: 16, t: 20, b: 28 }

function niceMax(n: number) {
  if (n <= 4) return 4
  const step = 10 ** Math.floor(Math.log10(n))
  return Math.ceil(n / step) * step
}

function Chart({ points, W }: { points: GrowthPoint[]; W: number }) {
  const max = niceMax(Math.max(...points.map((p) => p.newCount)))
  const iw = W - PAD.l - PAD.r
  const ih = H - PAD.t - PAD.b
  const x = (i: number) => PAD.l + (points.length === 1 ? iw / 2 : (i / (points.length - 1)) * iw)
  const y = (v: number) => PAD.t + ih - (v / max) * ih
  const line = points.map((p, i) => `${i ? 'L' : 'M'}${x(i)},${y(p.newCount)}`).join(' ')
  const area = `${line} L${x(points.length - 1)},${y(0)} L${x(0)},${y(0)} Z`
  const every = Math.ceil(points.length / Math.max(2, Math.floor(W / 70))) // keep x labels apart
  const showValues = points.length <= W / 32
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="h-auto w-full" role="img" aria-label={vi.overview.growthTitle}>
      <defs>
        <linearGradient id="growth-fill" x1="0" x2="0" y1="0" y2="1">
          <stop offset="0%" stopColor="#247a71" stopOpacity="0.18" />
          <stop offset="100%" stopColor="#247a71" stopOpacity="0" />
        </linearGradient>
      </defs>
      {[0, 0.5, 1].map((f) => (
        <g key={f}>
          <line x1={PAD.l} x2={W - PAD.r} y1={y(max * f)} y2={y(max * f)} stroke="#f0f0f0" />
          <text x={PAD.l - 6} y={y(max * f) + 3} textAnchor="end" className="fill-neutral-400 text-[10px]">{Math.round(max * f)}</text>
        </g>
      ))}
      <path d={area} fill="url(#growth-fill)" />
      <path d={line} fill="none" stroke="#247a71" strokeWidth="2" strokeLinejoin="round" />
      {points.map((p, i) => (
        <g key={i}>
          <circle cx={x(i)} cy={y(p.newCount)} r="3.5" fill="#fff" stroke="#247a71" strokeWidth="2">
            <title>{vi.overview.growthPoint(p.label, p.newCount, p.total)}</title>
          </circle>
          {showValues && p.newCount > 0 && <text x={x(i)} y={y(p.newCount) - 8} textAnchor="middle" className="fill-neutral-800 text-[10px] font-semibold">{p.newCount}</text>}
          {i % every === 0 && <text x={x(i)} y={H - 8} textAnchor="middle" className="fill-neutral-500 text-[10px]">{p.label}</text>}
        </g>
      ))}
    </svg>
  )
}

export function GrowthCard({ data, newCount }: { data: Record<GrowthUnit, GrowthPoint[]>; newCount: Compared }) {
  // Draw at the real width, so text keeps its size whether the card is narrow or full width.
  const box = useRef<HTMLDivElement>(null)
  const [width, setWidth] = useState(560)
  useEffect(() => {
    const el = box.current
    if (!el) return
    const ro = new ResizeObserver(([e]) => setWidth(Math.max(280, Math.round(e.contentRect.width))))
    ro.observe(el)
    return () => ro.disconnect()
  }, [])
  // Grouping that fits the period: days up to a month, then weeks, then months.
  const [unit, setUnit] = useState<GrowthUnit>(data.day.length <= 31 ? 'day' : data.day.length <= 120 ? 'week' : 'month')
  const points = data[unit]
  const total = points.at(-1)?.total ?? 0
  const pct = percentChange(newCount)
  const empty = points.every((p) => p.newCount === 0)
  const o = vi.overview
  return (
    <Card
      icon={TrendingUp}
      title={o.growthTitle}
      hint={`${o.growthNew(num(newCount.value))}${pct === null ? '' : ` · ${pct >= 0 ? '+' : ''}${pct}% ${o.vsPrev}`} · ${o.growthTotal(num(total))}`}
      right={
        <div role="group" aria-label={o.growthTitle} className="flex rounded-lg border border-neutral-200 p-0.5">
          {(['day', 'week', 'month'] as const).map((u) => (
            <button key={u} type="button" aria-pressed={unit === u} onClick={() => setUnit(u)}
              className={`min-h-8 rounded-md px-3 text-xs font-medium ${unit === u ? 'bg-brand-600 text-white' : 'text-neutral-600 hover:text-neutral-900'}`}>
              {o.unit[u]}
            </button>
          ))}
        </div>
      }
    >
      <div ref={box} className="min-w-0">{empty ? <CardEmpty text={o.growthEmpty} /> : <Chart points={points} W={width} />}</div>
    </Card>
  )
}
