// apps/crm/src/lib/crm/reports/chat-metrics.ts
// "Tin nhắn" card of Báo cáo (step E2). Pure functions over message rows read WITHOUT the body.
//
// Definitions (kept in step with the stamps in migrations 046/047/051):
//   customer message = sender 'contact'          staff reply = direction 'out' and sender 'user'
//   bot message      = sender 'bot' | 'system' | 'api'
//   A CRM send the channel rejected (delivery_failed_at) is ignored everywhere except "gửi không thành công".
//   Inbound run      = the customer's message(s) since the last staff reply (or the start). Bot replies do NOT
//                      close a run. Response time = first message of the run -> next staff reply.
//   Only runs that START inside [start, end) are measured; a reply may land after `end` if the caller loaded it.
import { median, rate } from './metrics'

export type ReportMessage = {
  conversation: string
  direction: 'in' | 'out'
  sender_type: 'contact' | 'bot' | 'user' | 'api' | 'system'
  sent_by: string | null
  sent_at: string
  failed: boolean
  /** owner of the customer this conversation belongs to */
  owner_id: string | null
}

export type StaffChatRow = { id: string | null; replies: number; failed: number }
export type ChatReport = {
  customer: number
  staff: number
  bot: number
  conversations: number
  response: {
    runs: number
    answered: number
    unanswered: number
    medianMs: number | null
    /** % of runs answered within 1 h / 24 h (waiting runs younger than that are left out) */
    within1h: number | null
    within24h: number | null
  }
  /** Admin overview only: replies sent and failed sends per staff member; `id: null` = "Nhân viên khác" (typed in ChatbotX). */
  perStaff: StaffChatRow[]
}

const HOUR = 3_600_000
const t = (iso: string) => new Date(iso).getTime()
const isStaffReply = (m: ReportMessage) => m.direction === 'out' && m.sender_type === 'user'

/** @param scope staff filter: customer/bot/conversation/response figures cover that person's customers; reply counts are the messages they sent. */
export function chatReport(messages: ReportMessage[], start: Date, end: Date, scope: string | null, now: Date = new Date()): ChatReport {
  const s = start.getTime()
  const e = end.getTime()
  const inRange = (m: ReportMessage) => t(m.sent_at) >= s && t(m.sent_at) < e
  const owned = (m: ReportMessage) => scope === null || m.owner_id === scope

  let customer = 0
  let bot = 0
  let staff = 0
  const convs = new Set<string>()
  const per = new Map<string | null, { replies: number; failed: number }>()
  const bump = (id: string | null, key: 'replies' | 'failed') => {
    const row = per.get(id) ?? { replies: 0, failed: 0 }
    row[key]++
    per.set(id, row)
  }

  for (const m of messages) {
    if (!inRange(m)) continue
    if (m.failed) {
      if (m.sent_by !== null && (scope === null || m.sent_by === scope)) bump(m.sent_by, 'failed')
      continue
    }
    if (isStaffReply(m)) {
      if (scope === null || m.sent_by === scope) {
        staff++
        bump(m.sent_by, 'replies')
      }
    }
    if (!owned(m)) continue
    if (m.sender_type === 'contact') customer++
    else if (!isStaffReply(m)) bot++
    convs.add(m.conversation)
  }

  // Response runs, per conversation, in time order, only non-failed messages of owned customers.
  const byConv = new Map<string, ReportMessage[]>()
  for (const m of messages) {
    if (m.failed || !owned(m)) continue
    const list = byConv.get(m.conversation)
    if (list) list.push(m)
    else byConv.set(m.conversation, [m])
  }
  const waits: number[] = []
  const open: number[] = [] // start times of runs still waiting for a staff reply
  let unanswered = 0
  for (const list of byConv.values()) {
    list.sort((a, b) => t(a.sent_at) - t(b.sent_at))
    let runStart: number | null = null
    for (const m of list) {
      if (m.sender_type === 'contact') {
        if (runStart === null) runStart = t(m.sent_at)
      } else if (isStaffReply(m) && runStart !== null) {
        if (runStart >= s && runStart < e) waits.push(Math.max(0, t(m.sent_at) - runStart))
        runStart = null
      }
    }
    if (runStart !== null && runStart >= s && runStart < e) { unanswered++; open.push(runStart) }
  }

  const runs = waits.length + unanswered
  const perStaff = scope === null
    ? [...per.entries()].map(([id, v]) => ({ id, ...v })).sort((a, b) => b.replies - a.replies || b.failed - a.failed || (a.id === null ? 1 : b.id === null ? -1 : a.id.localeCompare(b.id)))
    : []
  return {
    customer, staff, bot, conversations: convs.size,
    response: {
      runs, answered: waits.length, unanswered,
      medianMs: median(waits),
      within1h: within(waits, open, HOUR, now.getTime()),
      within24h: within(waits, open, 24 * HOUR, now.getTime()),
    },
    perStaff,
  }
}

/** Share answered within `limit`; a still-waiting run younger than `limit` is not yet a miss, so it stays out of the denominator. */
function within(waits: number[], open: number[], limit: number, nowMs: number): number | null {
  const hit = waits.filter((w) => w <= limit).length
  const missed = waits.length - hit + open.filter((st) => nowMs - st >= limit).length
  return rate(hit, hit + missed)
}

/** "12 phút", "3 giờ 20 phút", "2 ngày": parts for the card to word. */
export function durationParts(ms: number): { unit: 'minutes' | 'hours' | 'days'; n: number; rest: number } {
  const minutes = Math.round(ms / 60_000)
  if (minutes < 60) return { unit: 'minutes', n: minutes, rest: 0 }
  if (minutes < 48 * 60) return { unit: 'hours', n: Math.floor(minutes / 60), rest: minutes % 60 }
  return { unit: 'days', n: Math.floor(minutes / (24 * 60)), rest: 0 }
}
