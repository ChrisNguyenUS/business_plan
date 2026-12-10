'use client'

import { ArrowRight } from 'lucide-react'
import Link from 'next/link'
import LeadStatusBadge from '@/components/leads/LeadStatusBadge'
import type { LeadDetail, WeakSection } from '@/lib/n400/leads-shape'
import type { SectionKey } from '@mannaos/n400-growth'
import { useLang, useT } from '@/i18n/client'
import { formatDay, formatStamp } from '@/i18n/format'
import type { Lang } from '@/i18n/lang'

// Record<SectionKey, ...> ties this map to the union: adding a member to
// SectionKey without adding it here fails to compile. weakSection.section is
// a plain `text` RPC column though, so the lookup still casts and falls back
// to the raw value for an off-union surprise from the database.
const SECTION_LABELS: Record<SectionKey, string> = {
  whatmean: 'Speaking — What does this mean',
  yesno: 'Speaking — Yes/No questions',
  writing: 'Writing',
}

function Row({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="flex items-baseline justify-between gap-4 py-2 border-b border-line last:border-0">
      <span className="text-xs text-fg-tertiary shrink-0">
        {label}
      </span>
      <span className="text-sm text-fg text-right">{value}</span>
    </div>
  )
}

function Card({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div
      className="bg-background rounded-lg p-6 border border-line"
    >
      <h3 className="text-sm font-medium text-fg mb-3">{title}</h3>
      {children}
    </div>
  )
}

function touchLine(touch: Record<string, unknown> | null, direct: string): string {
  if (!touch) return '—'
  const parts = ['utm_source', 'utm_medium', 'utm_campaign']
    .map((key) => touch[key])
    .filter((v): v is string => typeof v === 'string' && v.length > 0)
  if (parts.length > 0) return parts.join(' / ')
  const referrer = touch['referrer']
  if (typeof referrer === 'string' && referrer.length > 0) return referrer
  const landing = touch['landing_page']
  return typeof landing === 'string' && landing.length > 0 ? landing : direct
}

export default function LeadSummaryPanel({
  lead,
  weakSection,
}: {
  lead: LeadDetail
  weakSection: WeakSection | null
}) {
  const t = useT().leads
  const s = t.summary
  const lang: Lang = useLang()
  // Timestamps show the Texas date; date-only values show as stored.
  const stamp = (value: string | null) => (value ? formatStamp(value, lang) : '—')
  const day = (value: string | null) => (value ? formatDay(value, lang) : '—')
  return (
    <div className="space-y-4">
      <Card title={s.lead}>
        <Row
          label={s.score}
          value={
            <span className="flex items-center gap-2 justify-end">
              <span className="font-bold text-fg">{lead.effective_score}</span>
              <LeadStatusBadge status={lead.effective_status} />
            </span>
          }
        />
        {/* Filed / timeline / guidance / interview answers live in the
            Profiling questions card, with whether each was asked at all. */}
        <Row label={s.stage} value={lead.journey_stage ? (t.stages[lead.journey_stage] ?? lead.journey_stage.replace(/_/g, ' ')) : '—'} />
        <Row
          label={s.interests}
          value={lead.service_interest?.length ? lead.service_interest.map((x) => t.services[x] ?? x).join(', ') : '—'}
        />
      </Card>

      <Card title={s.study}>
        <Row label={s.streak} value={s.days(lead.current_streak ?? 0)} />
        <Row label={s.lastActive} value={day(lead.last_activity_date)} />
        <Row
          label={s.weakest}
          value={
            weakSection
              ? s.weakestValue(
                  s.sections[weakSection.section] ?? SECTION_LABELS[weakSection.section as SectionKey] ?? weakSection.section,
                  weakSection.correct_pct,
                  weakSection.graded_total
                )
              : s.noGraded
          }
        />
      </Card>

      <Card title={s.consultation}>
        <Row label={s.requested} value={stamp(lead.consultation_requested_at)} />
        <Row label={s.booked} value={stamp(lead.consultation_booked_at)} />
        {lead.consultation_requested_at && (
          <Link
            href={`/consultations?lead=${lead.user_id}`}
            className="inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline mt-2"
          >
            {s.openInbox}
            <ArrowRight className="size-3.5" aria-hidden />
          </Link>
        )}
      </Card>

      <Card title={s.attribution}>
        <Row label={s.firstTouch} value={touchLine(lead.first_touch, s.direct)} />
        <Row label={s.lastTouch} value={touchLine(lead.last_touch, s.direct)} />
        <Row label={s.joined} value={stamp(lead.account_created_at)} />
        {/* lead.created_at is n400_lead_profiles.created_at, not the signup
            date — G1 backfilled it in bulk, so most leads share one
            timestamp. Labelled distinctly so it never reads as "Joined". */}
        <Row label={s.leadSince} value={stamp(lead.created_at)} />
      </Card>
    </div>
  )
}
