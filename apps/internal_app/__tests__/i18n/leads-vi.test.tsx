import '@testing-library/jest-dom'
import { render, screen } from '@testing-library/react'
import { I18nProvider } from '@/i18n/client'
import LeadStatusBadge from '@/components/leads/LeadStatusBadge'
import LeadKpis from '@/components/leads/LeadKpis'
import LeadProfilingCard from '@/components/leads/LeadProfilingCard'
import LeadSummaryPanel from '@/components/leads/LeadSummaryPanel'
import { LeadPeek } from '@/components/peek/LeadPeek'
import { describeEvent } from '@/lib/n400/timeline'
import { describeProfiling, type PromptDefinitionRow } from '@/lib/n400/profiling-status'
import { formatClock, formatDayHeading, formatMonthDay, formatStamp } from '@/i18n/format'

jest.mock('next/navigation', () => ({ useRouter: () => ({ push: jest.fn() }), usePathname: () => '/leads', useSearchParams: () => new URLSearchParams() }))
jest.mock('@/actions/leads', () => ({ setLeadHidden: jest.fn() }))
jest.mock('@/components/search/RecordVisit', () => ({ RecordVisit: () => null }))
jest.mock('@/components/peek/PeekHeader', () => ({ PeekHeader: ({ children }: { children: React.ReactNode }) => <div>{children}</div> }))

const vi = (node: React.ReactNode) => render(<I18nProvider lang="vi">{node}</I18nProvider>)

describe('leads in Vietnamese', () => {
  it('lead status badge', () => {
    vi(<LeadStatusBadge status="sales_ready" />)
    expect(screen.getByText('Sẵn sàng chốt')).toBeInTheDocument()
  })
  it('KPI tiles', () => {
    vi(
      <LeadKpis
        summary={{ practiced: 10, practiceCorrect: 7, accuracyPct: 70, mocksTaken: 2, mocksPassed: 1, activeDays: 3, lastActiveAt: '2026-12-02T01:00:00Z', daily: [] }}
      />
    )
    expect(screen.getByText('đúng 7/10')).toBeInTheDocument()
    expect(screen.getByText('1 bài đậu')).toBeInTheDocument()
    // 01:00 UTC on Dec 2 is still Dec 1 in Texas.
    expect(screen.getByText('30 ngày qua · gần nhất 1 thg 12')).toBeInTheDocument()
  })
  it('profiling card rows', () => {
    vi(
      <LeadProfilingCard
        rows={[
          { key: 'a', question: 'Have you filed?', status: 'ignored', answer: null, shownCount: 2, at: '2026-12-03T18:00:00Z', note: null },
          { key: 'b', question: 'When?', status: 'not_asked', answer: null, shownCount: 0, at: null, note: 'Hỏi sau 3 ngày luyện tập' },
        ]}
      />
    )
    expect(screen.getByText('Đã hiện 2 lần, chưa trả lời · gần nhất 3 thg 12')).toBeInTheDocument()
    expect(screen.getByText('đã trả lời 0/2')).toBeInTheDocument()
  })
  it('summary panel uses Texas dates and Vietnamese labels', () => {
    vi(
      <LeadSummaryPanel
        lead={{
          user_id: 'u1', full_name: 'A', email: null, journey_stage: 'waiting_interview', interview_date: null, effective_score: 40, effective_status: 'warm',
          current_streak: 3, last_activity_date: '2026-12-03', n400_filed: null, filing_timeline: null, interview_scheduled: null, wants_guidance: null,
          service_interest: ['immigration'], lead_score: 40, consultation_requested_at: '2026-12-02T03:00:00Z', consultation_booked_at: null,
          first_touch: null, last_touch: { utm_source: 'fb' }, created_at: '2026-12-01T12:00:00Z', account_created_at: null,
        }}
        weakSection={{ section: 'yesno', graded_total: 20, correct_pct: 55 }}
      />
    )
    expect(screen.getByText('Chờ phỏng vấn')).toBeInTheDocument()
    expect(screen.getByText('3 ngày')).toBeInTheDocument()
    expect(screen.getByText('Speaking — Câu hỏi Có/Không · 55% trên 20 câu')).toBeInTheDocument()
    expect(screen.getAllByText('1 thg 12, 2026')).toHaveLength(2) // requested (03:00 UTC) is still Dec 1 in Texas, and lead since
    expect(screen.getByText('Di trú')).toBeInTheDocument()
  })
  it('peek body', () => {
    vi(<LeadPeek data={{ kind: 'lead', id: 'u1', name: 'A', email: null, signedUp: '2026-12-02T03:00:00Z', journeyStage: 'filed', score: 5, status: 'cold', lastActive: '2026-12-03', hiddenAt: null, starred: false }} />)
    expect(screen.getByText('01/12/2026')).toBeInTheDocument()
    expect(screen.getByText('03/12/2026')).toBeInTheDocument()
    expect(screen.getByText('Đã nộp đơn')).toBeInTheDocument()
    expect(screen.getByText('Không')).toBeInTheDocument()
  })
})

describe('lead helpers keep English output and add Vietnamese', () => {
  it('describeEvent', () => {
    expect(describeEvent('mock_completed', { score: 3, total: 4, passed: true }).detail).toBe('3/4 · passed')
    expect(describeEvent('mock_completed', { score: 3, total: 4, passed: true }, undefined, 'vi')).toEqual({ icon: 'quiz', title: 'Hoàn thành bài thi thử', detail: '3/4 · đậu' })
    expect(describeEvent('cta_clicked', { cta_id: 's6_speaking_help' }, undefined, 'vi').title).toBe('CTA đã bấm: Speaking help')
  })
  it('describeProfiling notes', () => {
    const def: PromptDefinitionRow = { question_key: 'q', variant: 'a', text_en: 'Q?', options: [], trigger: { after_event: 'mock_completed', min_count: 2 }, depends_on: null, sort_order: 1 }
    expect(describeProfiling([def], [], {})[0].note).toBe('Asked after 2 mock tests')
    expect(describeProfiling([def], [], {}, 'vi')[0].note).toBe('Hỏi sau 2 bài thi thử')
  })
  it('date helpers', () => {
    expect(formatStamp('2026-12-02T03:00:00Z', 'en')).toBe('Dec 1, 2026')
    expect(formatMonthDay('2026-12-04', 'vi')).toBe('4 thg 12')
    expect(formatDayHeading('2026-12-04', 'vi')).toBe('Th 6, 4 thg 12, 2026')
    expect(formatDayHeading('2026-12-04', 'en')).toBe('Fri, Dec 4, 2026')
    expect(formatClock('2026-12-04T21:05:00Z', 'vi')).toBe('15:05')
  })
})
