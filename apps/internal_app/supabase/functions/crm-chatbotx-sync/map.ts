// Pure mapping + window helpers. No I/O.
import type { CbxContact, CbxConversation, CbxMessage } from './chatbotx.ts'

export interface IngestMessage {
  external_id: string
  direction: 'in' | 'out'
  sender_type: 'contact' | 'bot' | 'user' | 'api' | 'system'
  sender_external_id: string | null
  body: string
  attachments: { type: string; url: string }[]
  sent_at: string
}
export interface IngestPayload {
  contact: { external_id: string; name: string; phone: string; email: string; page_name: string }
  conversation: { external_id: string; channel: string }
  messages: IngestMessage[]
}
export interface SyncState {
  last_synced_at: string | null
  backfill_before: string | null
  backfill_done: boolean
}
export interface Window {
  from: Date
  to: Date
}

export const MAX_BODY = 5000
const clean = (s: string) => s.replaceAll('\u0000', '')
export const CHUNK = 500
const SENDER_TYPES = ['contact', 'bot', 'user', 'api', 'system']
const OVERLAP_MS = 10 * 60 * 1000
const BACKFILL_MS = 92 * 24 * 60 * 60 * 1000

export function mapChannel(raw: unknown): string {
  const c = String(raw ?? '').toLowerCase().replace(/[^a-z_]/g, '_').slice(0, 40)
  return c === '' ? 'unknown' : c
}

const LABELS: Record<string, string> = {
  image: '[ảnh]',
  gif: '[ảnh]',
  video: '[video]',
  audio: '[âm thanh]',
  file: '[tệp]',
}

export function mapMessage(m: CbxMessage): IngestMessage | null {
  if (m.type !== 'message') return null
  if (m.deletedAt) return null
  if (Number.isNaN(new Date(m.createdAt).getTime())) return null
  const direction = m.messageType === 'incoming' ? 'in' : m.messageType === 'outgoing' ? 'out' : null
  if (!direction) return null
  if (!SENDER_TYPES.includes(m.senderType)) return null

  const attachments: { type: string; url: string }[] = []
  const labels: string[] = []
  for (const a of m.attachments ?? []) {
    const label = LABELS[a.fileType] ?? '[tệp]'
    if (!labels.includes(label)) labels.push(label)
    const url = a.fallbackUrl ?? a.url
    if (url) attachments.push({ type: a.fileType, url })
  }
  const text = clean(m.text ?? '').trim()
  if (labels.length === 0 && m.contentType !== 'text') labels.push('[tin nhắn]')
  let body = [labels.join(' '), text].filter(Boolean).join(' ')
  if (body === '') body = '[tin nhắn]'

  return {
    external_id: String(m.id),
    direction,
    sender_type: m.senderType as IngestMessage['sender_type'],
    sender_external_id: m.senderId === null || m.senderId === undefined ? null : String(m.senderId),
    body: Array.from(body).slice(0, MAX_BODY).join(''),
    attachments,
    sent_at: new Date(m.createdAt).toISOString(),
  }
}

export function mapContact(c: CbxContact | null, conv: CbxConversation) {
  return {
    ...mapContactFields(String(conv.contactId), c),
    page_name: clean(conv.contactInboxes?.[0]?.inbox?.name ?? ''),
  }
}

/** Name/phone/email of a ChatbotX contact (null = not found: everything empty). */
export function mapContactFields(externalId: string, c: CbxContact | null) {
  const name = c?.fullName || [c?.firstName, c?.lastName].filter(Boolean).join(' ')
  return {
    external_id: externalId,
    name: clean(name ?? ''),
    phone: clean(c?.phoneNumber ?? ''),
    email: clean(c?.email ?? ''),
  }
}

export function buildPayloads(
  contact: IngestPayload['contact'],
  conversation: IngestPayload['conversation'],
  messages: IngestMessage[],
): IngestPayload[] {
  const out: IngestPayload[] = []
  for (let i = 0; i < messages.length; i += CHUNK) {
    out.push({ contact, conversation, messages: messages.slice(i, i + CHUNK) })
  }
  return out
}

/**
 * Recent changes: [last_synced_at - 10 min, min(from + 92 days, now)]. Null before the first run.
 * The API allows at most 92 days; after a longer outage the run catches up one slice at a time
 * (last_synced_at advances to the slice end), so nothing is skipped.
 */
export function incrementalWindow(state: SyncState, now: Date): Window | null {
  if (!state.last_synced_at) return null
  const from = new Date(new Date(state.last_synced_at).getTime() - OVERLAP_MS)
  return { from, to: new Date(Math.min(from.getTime() + BACKFILL_MS, now.getTime())) }
}

/** Older history, 92 days at a time, walking back. Null when finished. */
export function nextBackfillWindow(state: SyncState, now: Date): Window | null {
  if (state.backfill_done) return null
  const before = state.backfill_before ? new Date(state.backfill_before) : now
  return { from: new Date(before.getTime() - BACKFILL_MS), to: before }
}

/** Message paging stops once a page is older than this (incremental only, after backfill is done). */
export function messageCutoff(win: Window): Date {
  return new Date(win.from.getTime() - OVERLAP_MS)
}
