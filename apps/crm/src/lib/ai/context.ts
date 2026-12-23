// apps/crm/src/lib/ai/context.ts
// Plain-text views of CRM data for the model. The caller wraps the result in <data>.
import { vi } from '@/i18n/vi'
import { memberLabel } from '@/lib/crm/team'
import { formatDate, formatTime } from '@/lib/crm/tz'
import type { TodayRow, TodaySections } from '@/lib/crm/today'
import type { FollowUpTask, Interaction, Prospect, StageEvent, TeamMember } from '@/lib/crm/types'
import { followUpStatus } from '@/lib/followup/status'

const MAX_ROWS = 10

/** "16/12/2026 09:00" in the staff member's zone. */
const when = (iso: string, tz: string) => `${formatDate(iso, tz)} ${formatTime(iso, tz)}`

function task(t: FollowUpTask | null | undefined, tz: string): string {
  return t ? `${when(t.due_at, tz)}${t.next_action ? ` · ${t.next_action}` : ''}` : ''
}

function ownerName(p: Prospect, team: TeamMember[]): string {
  if (!p.owner_id) return vi.detail.unclaimed
  return memberLabel(team.find((m) => m.id === p.owner_id))
}

function line(p: Prospect, team: TeamMember[], now: Date, tz: string, next?: FollowUpTask | null): string {
  const f = followUpStatus(p, now, tz)
  const follow = f.level === 'none' ? '' : ` · ${vi.follow[f.level]} ${f.days ?? 0} ngày`
  const due = next ? ` · hẹn liên hệ ${task(next, tz)}` : ''
  return `id=${p.id} ${p.full_name} · ${p.phone || '-'} · ${vi.stage[p.stage]} · phụ trách ${ownerName(p, team)}${follow}${due}`
}

export function searchText(rows: Prospect[], team: TeamMember[], now: Date, tz: string): string {
  if (rows.length === 0) return 'Không tìm thấy khách nào.'
  return rows.slice(0, MAX_ROWS).map((p) => line(p, team, now, tz)).join('\n')
}

type Detail = { prospect: Prospect; interactions: Interaction[]; events: StageEvent[]; followUps?: FollowUpTask[] }

export function prospectText(detail: Detail, team: TeamMember[], now: Date, tz: string): string {
  const { prospect: p, interactions, events } = detail
  const open = (detail.followUps ?? []).find((t) => t.status === 'open' && t.prospect_id === p.id) ?? null
  const out: string[] = [line(p, team, now, tz)]
  const add = (label: string, v: string | number | null | undefined) => {
    if (v !== null && v !== undefined && v !== '') out.push(`${label}: ${v}`)
  }
  add('Họ tên', p.full_name)
  add('Điện thoại', p.phone)
  add('Email', p.email)
  add('Facebook (tên)', p.facebook_name)
  add('Facebook (link)', p.facebook_url)
  add('Năm sinh', p.birth_year)
  add('Thành phố', p.city)
  add('Bang / tỉnh', p.state_region)
  add('Đang ở', p.residence ? vi.residence[p.residence] : null)
  if (p.has_spouse) out.push('Vợ/chồng nộp kèm: có')
  if (p.children_ages.length) out.push(`Con: ${p.children_ages.join(', ')} tuổi`)
  add('Nguồn', p.source ? vi.source[p.source] : null)
  add('Chi tiết nguồn', p.source_detail)
  add('Bước', vi.stage[p.stage])
  add('Lịch hẹn', p.appointment_at ? when(p.appointment_at, tz) : null)
  add('Lý do không tiếp tục', p.lost_reason ? vi.lostReason[p.lost_reason] : null)
  add('Ghi chú lý do', p.lost_note)
  add('Hẹn liên hệ lại', open ? task(open, tz) : null)
  add('Nói chuyện được lần cuối', p.last_contacted_at ? when(p.last_contacted_at, tz) : null)
  add('Gọi lần cuối (kể cả không nghe máy)', p.last_called_at ? when(p.last_called_at, tz) : null)
  add('Liên lạc lần cuối', p.last_attempt_at ? when(p.last_attempt_at, tz) : null)
  add('Khách nhắn lần cuối', p.last_inbound_at ? when(p.last_inbound_at, tz) : null)
  add('Đổi bước lần cuối', when(p.stage_changed_at, tz))
  add('Tạo lúc', when(p.created_at, tz))
  add('Ghi chú chung', p.notes)
  if (p.converted_client_id) out.push('Đã chuyển thành khách hàng chính thức')

  const recent = events
    .filter((e) => e.prospect_id === p.id)
    .sort((a, b) => b.created_at.localeCompare(a.created_at))
    .slice(0, MAX_ROWS)
  if (recent.length) {
    out.push('Đổi bước gần nhất:')
    for (const e of recent) out.push(`${when(e.created_at, tz)} · ${e.from_stage ? vi.stage[e.from_stage] : '-'} → ${vi.stage[e.to_stage]}`)
  }

  out.push('Lần trao đổi gần nhất:')
  const talks = [...interactions].sort((a, b) => b.occurred_at.localeCompare(a.occurred_at)).slice(0, MAX_ROWS)
  if (talks.length === 0) out.push('(chưa có)')
  for (const i of talks) {
    const parts = [when(i.occurred_at, tz), vi.channel[i.channel], vi.outcome[i.outcome]]
    if (i.topics.length) parts.push(`chủ đề ${i.topics.map((t) => vi.topic[t]).join(', ')}`)
    if (i.customer_questions) parts.push(`hỏi: ${i.customer_questions}`)
    if (i.notes_to_remember) parts.push(`lưu ý: ${i.notes_to_remember}`)
    out.push(parts.join(' · '))
  }
  return out.join('\n')
}

export function todayText(s: TodaySections, now: Date, tz: string, team: TeamMember[] = []): string {
  const section = (title: string, rows: TodayRow[]) =>
    [`${title}:`, ...(rows.length ? rows.slice(0, MAX_ROWS).map((r) => line(r.prospect, team, now, tz, r.task)) : ['(trống)'])].join('\n')
  return [
    section(vi.today.appointments, s.appointments),
    section(vi.today.overdue, s.overdue),
    section(vi.today.due, s.due),
    section(vi.today.unclaimed, s.unclaimed),
  ].join('\n\n')
}
