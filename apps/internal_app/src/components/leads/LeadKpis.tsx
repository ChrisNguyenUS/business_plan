'use client'

import { dayKey, type ActivitySummary } from '@/lib/n400/activity'
import { useLang, useT } from '@/i18n/client'
import { formatMonthDay } from '@/i18n/format'

function Tile({ label, value, sub }: { label: string; value: string; sub: string }) {
  return (
    <div
      className="bg-background rounded-lg p-5 border border-line"
    >
      <p className="text-xs text-fg-tertiary">{label}</p>
      <p className="text-3xl font-semibold text-fg tracking-tight mt-1 tabular-nums">
        {value}
      </p>
      <p className="text-xs text-fg-secondary mt-1">{sub}</p>
    </div>
  )
}

export default function LeadKpis({ summary }: { summary: ActivitySummary }) {
  const t = useT().leads.kpis
  const lang = useLang()
  const { practiced, practiceCorrect, accuracyPct, mocksTaken, mocksPassed } = summary
  const last = summary.lastActiveAt ? formatMonthDay(dayKey(summary.lastActiveAt), lang) : t.never
  return (
    <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
      <Tile label={t.practiced} value={String(practiced)} sub={t.gradedPractice} />
      <Tile
        label={t.accuracy}
        value={accuracyPct === null ? '—' : `${accuracyPct}%`}
        sub={practiced > 0 ? t.correctOf(practiceCorrect, practiced) : t.noPractice}
      />
      <Tile
        label={t.mocks}
        value={String(mocksTaken)}
        sub={mocksTaken > 0 ? t.mocksPassed(mocksPassed) : t.none}
      />
      <Tile
        label={t.activeDays}
        value={String(summary.activeDays)}
        sub={t.last30(last)}
      />
    </div>
  )
}
