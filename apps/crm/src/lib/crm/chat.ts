// apps/crm/src/lib/crm/chat.ts
// Chat follow-up rules (owner 2026-12-18) and thread display. Pure functions.
import { isOpenStage } from './stages'
import { nameOf } from './team'
import { formatDate, zoneDay } from './tz'
import type { ChatMessage, Prospect } from './types'
import { vi } from '@/i18n/vi'

export type ChatFields = Pick<Prospect, 'id' | 'stage' | 'owner_id' | 'stage_changed_at' | 'last_inbound_at' | 'last_human_reply_at'>
export type ChatRow<P extends ChatFields = Prospect> = { prospect: P; since: string; ms: number }
export type ChatLists<P extends ChatFields = Prospect> = { needsReply: ChatRow<P>[]; silent: ChatRow<P>[]; lostReturned: ChatRow<P>[] }

const HOUR = 3_600_000
/** A human reply younger than this is not "silence" yet. */
export const SILENT_AFTER_MS = 24 * HOUR

const t = (iso: string | null | undefined) => (iso ? new Date(iso).getTime() : 0)

/** Customer wrote and no person has answered since (bot replies do not count). */
const awaitingReply = (p: ChatFields) => p.last_inbound_at !== null && t(p.last_inbound_at) > t(p.last_human_reply_at)

/** A lost customer wrote again after we closed them, and nobody has answered. Shown as a badge and a Today section. */
export function isLostReturned(p: ChatFields): boolean {
  return p.stage === 'lost' && awaitingReply(p) && t(p.last_inbound_at) > t(p.stage_changed_at)
}

/**
 * The three chat lists. "Mine" matches Today: I own it, nobody owns it, or its
 * open follow-up is assigned to me (`tasks`: prospect id -> task).
 */
export function chatLists<P extends ChatFields>(prospects: P[], now: Date, mineOnly: string | null, tasks: Map<string, { assigned_to: string | null }> = new Map()): ChatLists<P> {
  const visible = prospects.filter((p) => mineOnly === null || p.owner_id === mineOnly || p.owner_id === null || tasks.get(p.id)?.assigned_to === mineOnly)
  const nowMs = now.getTime()
  const needsReply: ChatRow<P>[] = []
  const silent: ChatRow<P>[] = []
  const lostReturned: ChatRow<P>[] = []

  for (const p of visible) {
    if (isLostReturned(p)) {
      const since = p.last_inbound_at as string
      lostReturned.push({ prospect: p, since, ms: nowMs - t(since) })
    } else if (isOpenStage(p.stage)) {
      if (awaitingReply(p)) {
        const since = p.last_inbound_at as string
        needsReply.push({ prospect: p, since, ms: nowMs - t(since) })
      } else if (p.last_human_reply_at && t(p.last_human_reply_at) > t(p.last_inbound_at) && nowMs - t(p.last_human_reply_at) >= SILENT_AFTER_MS) {
        silent.push({ prospect: p, since: p.last_human_reply_at, ms: nowMs - t(p.last_human_reply_at) })
      }
    }
  }
  const oldestFirst = (a: ChatRow<P>, b: ChatRow<P>) => b.ms - a.ms
  return { needsReply: needsReply.sort(oldestFirst), silent: silent.sort(oldestFirst), lostReturned: lostReturned.sort((a, b) => a.ms - b.ms) }
}

/** "5 giờ" under two days, "3 ngày" after. */
export function waitLabel(ms: number): string {
  const hours = Math.floor(ms / HOUR)
  if (hours < 1) return vi.chat.lessThanHour
  if (hours < 48) return vi.chat.hours(hours)
  return vi.chat.days(Math.floor(hours / 24))
}

/** Link to a conversation in ChatbotX; null (button hidden) when the workspace or conversation is unknown. */
export function chatUrl(workspaceId: string | undefined, conversationId: string | null | undefined): string | null {
  if (!workspaceId || !conversationId) return null
  return `https://chat.mannaos.com/space/${encodeURIComponent(workspaceId)}/inbox?conversationId=${encodeURIComponent(conversationId)}`
}

export type ThreadDay = { label: string; messages: ChatMessage[] }
export type Conversation = { conversationId: string; channel: string; days: ThreadDay[] }

/** Conversations newest first; inside each, messages oldest to newest, split by calendar day in `tz`. */
export function groupThread(messages: ChatMessage[], tz: string): Conversation[] {
  const byConv = new Map<string, ChatMessage[]>()
  for (const m of messages) byConv.set(m.external_conversation_id, [...(byConv.get(m.external_conversation_id) ?? []), m])
  const convs = [...byConv.entries()].map(([conversationId, list]) => {
    const sorted = [...list].sort((a, b) => t(a.sent_at) - t(b.sent_at))
    const days: ThreadDay[] = []
    let lastDay: number | null = null
    for (const m of sorted) {
      const day = zoneDay(new Date(m.sent_at), tz)
      if (day !== lastDay) days.push({ label: formatDate(m.sent_at, tz), messages: [] })
      days[days.length - 1].messages.push(m)
      lastDay = day
    }
    return { conversationId, channel: sorted[0].channel, days, last: t(sorted[sorted.length - 1].sent_at) }
  })
  return convs.sort((a, b) => b.last - a.last).map(({ conversationId, channel, days }) => ({ conversationId, channel, days }))
}

/** Customer = their name, bot = "Bot", staff = their name (or "Nhân viên"), API = "CRM". `names` = teamNames(). */
export function senderLabel(m: Pick<ChatMessage, 'sender_type' | 'sent_by'>, customerName: string, names: Record<string, string>): string {
  switch (m.sender_type) {
    case 'contact': return customerName
    case 'bot': return vi.chat.bot
    case 'user': return nameOf(names, m.sent_by) ?? vi.chat.staff
    case 'api': return vi.chat.crm
    default: return vi.chat.bot
  }
}

const DAY = 24 * HOUR
/** Meta channels only allow replies within 7 days of the customer's last message. */
const META_CHANNELS = ['messenger', 'instagram']

/**
 * Can we send into this conversation? Messenger/Instagram: closed when the newest inbound message is
 * more than 7 days old (or there is none); between 24 h and 7 d it is open but goes out with Meta's
 * human-agent tag (`humanTagged`, shown as a hint). Other channels are always open.
 * This is deliberately conservative (it only knows messages we synced): the server's 409
 * messagingWindowClosed answer is the source of truth and is shown if it disagrees.
 */
export function sendWindow(conversation: Pick<ChatMessage, 'channel' | 'direction' | 'sent_at'>[], now: Date): { open: boolean; humanTagged: boolean } {
  const channel = conversation[0]?.channel
  if (!channel || !META_CHANNELS.includes(channel)) return { open: true, humanTagged: false }
  let lastIn = 0
  for (const m of conversation) if (m.direction === 'in') lastIn = Math.max(lastIn, t(m.sent_at))
  if (lastIn === 0) return { open: false, humanTagged: false }
  const age = now.getTime() - lastIn
  if (age > 7 * DAY) return { open: false, humanTagged: false }
  return { open: true, humanTagged: age > DAY }
}

/** One line of the activity feed: a conversation's messages on one local day. */
export type ChatDayItem = {
  id: string
  conversationId: string
  channel: string
  /** Time of the newest message that day. */
  at: string
  total: number
  customer: number
  bot: number
  /** Human replies by name, most first. Failed sends are not in here. */
  staff: { name: string; count: number }[]
  /** CRM sends the channel rejected (051). */
  failed: number
}

/** One item per (local day in `tz`, conversation), newest first. `names` = teamNames(). */
export function chatActivity(messages: ChatMessage[], tz: string, names: Record<string, string>): ChatDayItem[] {
  const groups = new Map<string, { conversationId: string; channel: string; day: number; list: ChatMessage[] }>()
  for (const m of messages) {
    const day = zoneDay(new Date(m.sent_at), tz)
    const key = `${m.external_conversation_id}|${day}`
    const g = groups.get(key) ?? { conversationId: m.external_conversation_id, channel: m.channel, day, list: [] }
    g.list.push(m)
    groups.set(key, g)
  }
  const items: ChatDayItem[] = []
  for (const g of groups.values()) {
    let customer = 0
    let bot = 0
    let failed = 0
    let at = g.list[0].sent_at
    const staff = new Map<string, number>()
    for (const m of g.list) {
      if (t(m.sent_at) > t(at)) at = m.sent_at
      if (m.delivery_failed_at) { failed++; continue }
      if (m.sender_type === 'contact') customer++
      else if (m.sender_type === 'bot' || m.sender_type === 'system') bot++
      else {
        const who = m.sender_type === 'api' ? vi.chat.crm : nameOf(names, m.sent_by) ?? vi.chat.staff
        staff.set(who, (staff.get(who) ?? 0) + 1)
      }
    }
    items.push({
      id: `chat-${g.conversationId}-${g.day}`, conversationId: g.conversationId, channel: g.channel, at,
      total: g.list.length, customer, bot, failed,
      staff: [...staff.entries()].map(([name, count]) => ({ name, count })).sort((a, b) => b.count - a.count || a.name.localeCompare(b.name)),
    })
  }
  return items.sort((a, b) => t(b.at) - t(a.at))
}
