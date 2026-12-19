// apps/crm/src/lib/crm/chat-inbox.ts
// The Chat page (step E1): one row per ChatbotX conversation (crm_channel_links).
// Pure functions: URL params, status, filters, search and highlighting. Data is read in db.ts.
import { chatLists, isLostReturned, type ChatFields } from './chat'
import type { ChatMessage } from './types'

export const PAGE_SIZE = 50
export const MIN_QUERY = 2
export const MAX_QUERY = 100

export type InboxStatus = 'needs_reply' | 'silent' | 'lost_returned' | 'none'
export const STATUS_FILTERS = ['all', 'needs_reply', 'silent', 'lost_returned'] as const
export type StatusFilter = (typeof STATUS_FILTERS)[number]

export type InboxProspect = ChatFields & { full_name: string; phone: string | null; facebook_name: string | null }
export type InboxLast = Pick<ChatMessage, 'direction' | 'sender_type' | 'sent_by' | 'body' | 'sent_at'> & { hasAttachment: boolean }
export type InboxLink = {
  linkId: string
  prospect: InboxProspect
  /** Newest non-failed message (null when the link has none yet). */
  last: (InboxLast & { channel: string; conversationId: string }) | null
}
/** Newest message of a conversation whose body matched the search. */
export type SearchHit = { body: string; sentAt: string }

export type InboxParams = { status: StatusFilter; staff: string; channel: string; q: string | null; page: number }

const one = (v: string | string[] | undefined) => (typeof v === 'string' ? v : '')

/** Trimmed, at most MAX_QUERY characters; null (no search) under MIN_QUERY. */
export function normalizeQuery(raw: string): string | null {
  const q = raw.replace(/\s+/g, ' ').trim().slice(0, MAX_QUERY).trim()
  return q.length >= MIN_QUERY ? q : null
}

/**
 * Pattern for a plain `.ilike('body', pattern)` (a value, never part of a hand-built `or()` string):
 * `\ % _` are escaped; `*` is a wildcard alias in PostgREST's like operators and cannot be escaped, so it becomes `_`.
 */
export function ilikePattern(q: string): string {
  return `%${q.replace(/[\\%_]/g, (c) => `\\${c}`).replace(/\*/g, '_')}%`
}

/**
 * URL → filters. Staff: admin may pick any team member, others only themselves ("của tôi"), same rule as Báo cáo.
 * Channel: kept only when it looks like a channel code (matched against the rows later).
 */
export function parseInboxParams(sp: Record<string, string | string[] | undefined>, opts: { isAdmin: boolean; meId: string | null; teamIds: string[] }): InboxParams {
  const status = (STATUS_FILTERS as readonly string[]).includes(one(sp.status)) ? (one(sp.status) as StatusFilter) : 'all'
  const wanted = one(sp.staff)
  const staff = opts.isAdmin ? (opts.teamIds.includes(wanted) ? wanted : '') : wanted !== '' && wanted === opts.meId ? wanted : ''
  const rawChannel = one(sp.channel)
  const channel = /^[a-z_]{1,40}$/.test(rawChannel) ? rawChannel : ''
  const page = Number.parseInt(one(sp.page), 10)
  return { status, staff, channel, q: normalizeQuery(one(sp.q)), page: Number.isFinite(page) && page > 0 ? Math.min(page, 10_000) : 1 }
}

/** Same meaning as the Today lists, for one customer. Lost customers can only be "Khách cũ nhắn lại". */
export function statusOf(p: ChatFields, now: Date): InboxStatus {
  if (isLostReturned(p)) return 'lost_returned'
  const l = chatLists([p], now, null)
  if (l.needsReply.length) return 'needs_reply'
  if (l.silent.length) return 'silent'
  return 'none'
}

const plain = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D').toLowerCase()
const digits = (s: string) => s.replace(/\D/g, '')

/** Name / Facebook name (ignoring case and accents) or phone digits contain the query. */
export function matchesPerson(p: Pick<InboxProspect, 'full_name' | 'phone' | 'facebook_name'>, q: string): boolean {
  const needle = plain(q)
  if (plain(p.full_name).includes(needle)) return true
  if (p.facebook_name && plain(p.facebook_name).includes(needle)) return true
  const d = digits(q)
  // Phone digits only when the query looks like a phone number, so "Lan 0912" does not match on the number alone.
  return /^[\d\s().+-]+$/.test(q) && d.length >= MIN_QUERY && p.phone !== null && digits(p.phone).includes(d)
}

export type InboxRow = {
  link: InboxLink
  status: InboxStatus
  hit: SearchHit | null
}

/** Apply status / staff / channel / search, newest message first, then paginate. `hits`: linkId → newest matching message. */
export function buildInbox(links: InboxLink[], params: InboxParams, now: Date, hits: Map<string, SearchHit> = new Map()): { rows: InboxRow[]; total: number; page: number; pages: number } {
  const matched: InboxRow[] = []
  for (const link of links) {
    const status = statusOf(link.prospect, now)
    if (params.status !== 'all' && status !== params.status) continue
    if (params.staff && link.prospect.owner_id !== params.staff) continue
    if (params.channel && link.last?.channel !== params.channel) continue
    const hit = params.q ? hits.get(link.linkId) ?? null : null
    if (params.q && !hit && !matchesPerson(link.prospect, params.q)) continue
    matched.push({ link, status, hit })
  }
  const at = (r: InboxRow) => (r.link.last ? new Date(r.link.last.sent_at).getTime() : 0)
  matched.sort((a, b) => at(b) - at(a) || a.link.linkId.localeCompare(b.link.linkId))
  const pages = Math.max(1, Math.ceil(matched.length / PAGE_SIZE))
  const page = Math.min(params.page, pages)
  return { rows: matched.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE), total: matched.length, page, pages }
}

export type Segment = { text: string; hit: boolean }

/**
 * One-line excerpt of `body` around the first match of `q` (case-insensitive), split into plain and matching
 * text. The page renders these as text nodes only, so nothing in a message can inject markup.
 */
export function highlight(body: string, q: string | null, max = 120): Segment[] {
  const text = body.replace(/\s+/g, ' ').trim()
  if (!q) return [{ text: clip(text, max), hit: false }]
  const lower = text.toLowerCase()
  const needle = q.toLowerCase()
  const at = lower.length === text.length ? lower.indexOf(needle) : -1 // length changes only with exotic case folding: skip marking
  if (at < 0) return [{ text: clip(text, max), hit: false }]
  const before = Math.max(0, at - Math.floor((max - needle.length) / 3))
  const end = Math.min(text.length, before + Math.max(max, needle.length))
  const out: Segment[] = []
  const lead = before > 0 ? '…' : ''
  if (at > before || lead) out.push({ text: lead + text.slice(before, at), hit: false })
  out.push({ text: text.slice(at, at + needle.length), hit: true })
  const tail = text.slice(at + needle.length, end) + (end < text.length ? '…' : '')
  if (tail) out.push({ text: tail, hit: false })
  return out
}

function clip(s: string, max: number): Segment['text'] {
  return s.length > max ? `${s.slice(0, max)}…` : s
}

const HOUR = 3_600_000
/** "dưới 1 giờ", "5 giờ", "3 ngày" parts, for "… trước". */
export function agoParts(ms: number): { unit: 'lessThanHour' | 'hours' | 'days'; n: number } {
  const hours = Math.floor(ms / HOUR)
  if (hours < 1) return { unit: 'lessThanHour', n: 0 }
  if (hours < 48) return { unit: 'hours', n: hours }
  return { unit: 'days', n: Math.floor(hours / 24) }
}
