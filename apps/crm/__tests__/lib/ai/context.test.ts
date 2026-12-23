import { assistantSystemPrompt } from '@/lib/ai/prompt'
import { prospectText, searchText, todayText } from '@/lib/ai/context'
import type { FollowUpTask, Interaction, Prospect, StageEvent, TeamMember } from '@/lib/crm/types'
import type { TodaySections } from '@/lib/crm/today'
import { followUpStatus } from '@/lib/followup/status'

const now = new Date('2026-12-16T18:00:00Z')
const TZ = 'America/Chicago'
const team: TeamMember[] = [{ id: 'u1', full_name: 'Minh', role: 'sales' }]
const mk = (o: Partial<Prospect> = {}): Prospect => ({
  id: '11111111-1111-4111-8111-111111111111', full_name: 'Chị Lan', phone: '0912345678', email: null, facebook_name: null, facebook_url: null,
  birth_year: null, city: null, state_region: null, residence: null, has_spouse: false, children_ages: [], children: [], source: null, source_detail: null, service: 'eb3',
  owner_id: 'u1', notes: null, stage: 'consulting', appointment_at: null, lost_reason: null, lost_note: null, next_follow_up_on: null,
  last_contacted_at: '2026-12-01T18:00:00Z', last_called_at: null, last_attempt_at: null, last_inbound_at: null, stage_changed_at: '2026-12-01T18:00:00Z',
  converted_client_id: null, converted_eb3_case_id: null, created_at: '2026-11-20T18:00:00Z', ...o,
})
const talk = (i: number): Interaction => ({
  id: `i${i}`, prospect_id: 'p', author_id: null, outcome: 'reached', occurred_at: `2026-12-${String(i).padStart(2, '0')}T18:00:00Z`, duration_minutes: null,
  channel: 'call', topics: ['cost'], customer_questions: `q${i}`, notes_to_remember: `n${i}`, created_at: '',
})

describe('searchText', () => {
  it('formats owned red and unowned prospects', () => {
    const red = mk()
    const lvl = followUpStatus(red, now)
    expect(lvl.level).toBe('red')
    const text = searchText([red, mk({ id: 'x', full_name: 'Anh B', phone: null, owner_id: null, last_contacted_at: null, created_at: '2026-12-16T12:00:00Z' })], team, now, TZ)
    const [a, b] = text.split('\n')
    expect(a).toBe(`id=${red.id} Chị Lan · 0912345678 · Tư vấn · phụ trách Minh · Đỏ ${lvl.days} ngày`)
    expect(b).toContain('id=x Anh B · - · Tư vấn · phụ trách Chưa phân công')
  })
  it('says so when empty and caps at 10', () => {
    expect(searchText([], team, now, TZ)).toBe('Không tìm thấy khách nào.')
    expect(searchText(Array.from({ length: 14 }, (_, i) => mk({ id: `p${i}` })), team, now, TZ).split('\n')).toHaveLength(10)
  })
})

describe('prospectText', () => {
  it('has family line and newest 10 conversations first', () => {
    const t = prospectText({ prospect: mk({ children_ages: [15, 19], has_spouse: true, facebook_url: 'https://facebook.com/lan' }), interactions: Array.from({ length: 12 }, (_, i) => talk(i + 1)), events: [] as StageEvent[] }, team, now, TZ)
    expect(t).toContain('Con: 15, 19 tuổi')
    expect(t).toContain('Facebook (link): https://facebook.com/lan')
    const rows = t.split('Lần trao đổi gần nhất:\n')[1].split('\n')
    expect(rows).toHaveLength(10)
    expect(rows[0]).toContain('hỏi: q12')
    expect(rows[9]).toContain('hỏi: q3')
    expect(rows[0]).toContain('chủ đề Chi phí')
  })
})

describe('times in the user zone', () => {
  const task = { id: 't1', prospect_id: 'p1', due_at: '2026-12-18T15:00:00Z', next_action: 'Gửi bảng chi phí', assigned_to: null, status: 'open', source_interaction_id: null, created_by: null, created_at: '2026-12-16T12:00:00Z', closed_by: null } as unknown as FollowUpTask
  it('shows the open follow-up in the user zone on the prospect', () => {
    const p = mk({ id: 'p1' })
    expect(prospectText({ prospect: p, interactions: [], events: [], followUps: [task] }, team, now, 'Asia/Ho_Chi_Minh')).toContain('Hẹn liên hệ lại: 18/12/2026 22:00 · Gửi bảng chi phí')
    expect(prospectText({ prospect: p, interactions: [], events: [], followUps: [task] }, team, now, TZ)).toContain('Hẹn liên hệ lại: 18/12/2026 09:00')
  })
  it('puts the task on Today rows', () => {
    const row = { prospect: mk({ id: 'p1' }), follow: followUpStatus(mk(), now), lastQuestion: null, task }
    expect(todayText({ appointments: [], unclaimed: [], overdue: [], due: [row] }, now, TZ, team)).toContain('hẹn liên hệ 18/12/2026 09:00 · Gửi bảng chi phí')
  })
})

describe('todayText', () => {
  it('has four headings and (trống)', () => {
    const row = { prospect: mk(), follow: followUpStatus(mk(), now), lastQuestion: null, task: null }
    const s: TodaySections = { appointments: [], unclaimed: [], overdue: [row], due: [] }
    const t = todayText(s, now, TZ, team)
    expect(t).toContain('Lịch hẹn hôm nay:\n(trống)')
    expect(t).toContain('Quá hạn:\nid=')
    expect(t).toContain('Đến hạn hôm nay:\n(trống)')
    expect(t).toContain('Khách mới chưa ai nhận:\n(trống)')
  })
})

describe('assistantSystemPrompt', () => {
  it('carries date and key rules', () => {
    const p = assistantSystemPrompt('2026-12-16', 'Asia/Ho_Chi_Minh')
    for (const s of ['2026-12-16', 'Asia/Ho_Chi_Minh', 'note_remaining_steps', '<data>', 'Vietnamese', 'Facebook link']) expect(p).toContain(s)
  })
})
