// Orchestration of one sync run. All I/O is injected so it can be tested.
import { type ChatbotxClient, type CbxContact, NotFoundError, PermanentError, TransientError } from './chatbotx.ts'
import {
  buildPayloads,
  incrementalWindow,
  mapChannel,
  mapContact,
  mapContactFields,
  mapMessage,
  messageCutoff,
  nextBackfillWindow,
  type IngestMessage,
  type IngestPayload,
  type SyncState,
  type Window,
} from './map.ts'

export class InvalidInputError extends Error {}
/** Returns {inserted, created_prospect}. Throws InvalidInputError for bad data, anything else = transient. */
export type Ingest = (p: IngestPayload) => Promise<{ inserted: number; created_prospect: boolean }>

export interface RunResult {
  conversations: number
  inserted: number
  created_prospects: number
  skipped: number
  errors: string[]
  incrementalDone: boolean // true when there was none to do, or it finished
  incrementalTo: Date | null // end of the incremental slice (new last_synced_at when done)
  backfillDone: boolean // new value
  backfillBefore: string | null // new value
  partial: boolean
  sendFailed: number // CRM sends marked failed this run
  namesUpdated: number // CRM prospects whose name/phone/email changed from the contact refresh
}

/** A CRM send that is old enough that the channel has had its say. */
export interface CheckableSend {
  external_message_id: string
  external_conversation_id: string
  sent_at: string
}
/** Injected I/O for the failed-send check (service-role select + crm_mark_send_failed). */
export interface SendChecker {
  due(): Promise<CheckableSend[]>
  mark(externalMessageId: string): Promise<boolean>
}

/** Injected I/O for the contact refresh (select due links + crm_refresh_chat_contact). */
export interface ContactRefresher {
  /** ChatbotX contact ids, least recently checked first. */
  due(): Promise<string[]>
  apply(c: ContactFields): Promise<boolean> // true = the CRM prospect changed
}
export type ContactFields = ReturnType<typeof mapContactFields>

type Conv = Awaited<ReturnType<ChatbotxClient['listConversations']>>['data'][number]

export async function runSync(a: {
  client: ChatbotxClient
  ingest: Ingest
  state: SyncState
  now: Date
  budgetMs: number
  historyFloor: Date
  clock?: () => number
  sends?: SendChecker
  contacts?: ContactRefresher
}): Promise<RunResult> {
  const { client, ingest, state, now } = a
  const clock = a.clock ?? Date.now
  const deadline = clock() + a.budgetMs
  const r: RunResult = {
    conversations: 0, inserted: 0, created_prospects: 0, skipped: 0, errors: [],
    incrementalDone: true, incrementalTo: null, backfillDone: state.backfill_done,
    backfillBefore: state.backfill_before, partial: false, sendFailed: 0, namesUpdated: 0,
  }
  const contacts = new Map<string, CbxContact | null>()
  const seen = new Set<string>()
  const fullHistory = !state.backfill_done // until backfill finishes, never cut message paging short
  let lastActivity: number | null = null // activity time of the last fully processed conversation

  /** Returns false when the time budget ended the conversation early. */
  async function processConversation(conv: Conv, win: Window): Promise<boolean> {
    const cutoff = fullHistory ? null : messageCutoff(win).getTime()
    const mapped: IngestMessage[] = []
    let cursor: string | null = null
    let complete = true
    do {
      const page = await client.listMessages(conv.id, cursor)
      for (const m of page.data) {
        const x = mapMessage(m)
        if (x) mapped.push(x)
      }
      cursor = page.nextCursor
      if (cutoff !== null && page.data.length > 0 && page.data.every((m) => new Date(m.createdAt).getTime() < cutoff)) break
      if (cursor && clock() > deadline) {
        complete = false
        break
      }
    } while (cursor)
    if (mapped.length === 0) {
      r.skipped++
      return complete
    }
    let c = conv.contact
    if (!c) {
      if (!contacts.has(conv.contactId)) contacts.set(conv.contactId, await client.getContact(conv.contactId))
      c = contacts.get(conv.contactId) ?? null
    }
    const channel = mapChannel(conv.contactInboxes?.[0]?.channel)
    for (const p of buildPayloads(mapContact(c, conv), { external_id: String(conv.id), channel }, mapped)) {
      const res = await ingest(p)
      r.inserted += res.inserted
      if (res.created_prospect) r.created_prospects++
    }
    return complete
  }

  /** True when the whole window was processed. */
  async function processWindow(win: Window): Promise<boolean> {
    let cursor: string | null = null
    do {
      const page = await client.listConversations({ from: win.from.toISOString(), to: win.to.toISOString(), cursor })
      for (const conv of page.data) {
        if (seen.has(conv.id)) continue
        seen.add(conv.id)
        if (clock() > deadline) return false
        let complete = true
        try {
          complete = await processConversation(conv, win)
          if (complete) r.conversations++
        } catch (e) {
          if (e instanceof InvalidInputError || e instanceof PermanentError) {
            r.skipped++
            r.errors.push(`conversation ${conv.id}: ${e instanceof InvalidInputError ? 'invalid' : e.message}`)
          } else {
            throw e
          }
        }
        if (!complete) return false
        const t = new Date(conv.lastActivityAt ?? conv.updatedAt).getTime()
        if (!Number.isNaN(t)) lastActivity = t
      }
      cursor = page.nextCursor
    } while (cursor)
    return true
  }

  // Transient errors end the window as unfinished; anything else propagates to the caller.
  async function guarded(win: Window): Promise<boolean> {
    try {
      return await processWindow(win)
    } catch (e) {
      if (e instanceof TransientError) {
        r.errors.push(e.message)
        return false
      }
      throw e
    }
  }

  const inc = incrementalWindow(state, now)
  if (inc) {
    r.incrementalTo = inc.to
    r.incrementalDone = await guarded(inc)
    if (!r.incrementalDone) r.partial = true
  }
  const back = r.partial ? null : nextBackfillWindow(state, now)
  if (back) {
    lastActivity = null
    const done = await guarded(back)
    if (done) {
      if (back.from.getTime() <= a.historyFloor.getTime()) r.backfillDone = true
      else r.backfillBefore = back.from.toISOString()
    } else {
      r.partial = true
      // Resume just below the last conversation we finished (list is newest activity first). Only ever move down.
      if (lastActivity !== null && lastActivity + 1 < back.to.getTime()) {
        r.backfillBefore = new Date(lastActivity + 1).toISOString()
      }
    }
  }
  if (a.sends) await checkSends(a.sends, client, r, deadline, clock)
  if (a.contacts) await refreshContacts(a.contacts, client, r, deadline, clock)
  return r
}

const MIN_BUDGET_LEFT_MS = 20_000
const CONFIRM_PAGES = 3

/**
 * ChatbotX deletes a message the channel finally rejects. A 404 from get-by-id is only a suspicion
 * (it can also come from a swallowed shard error or a merged conversation), so it is confirmed by
 * listing the conversation: the id must be absent AND the pages must reach back past sent_at
 * (oldest entry older than sent_at, or no more pages). Any error, or a still-live message, marks
 * nothing; the next run tries again. deletedAt is not a channel rejection (comment moderation): ignored.
 * Never logs ids or text.
 */
async function confirmedGone(client: ChatbotxClient, s: CheckableSend): Promise<boolean> {
  const sentAt = new Date(s.sent_at).getTime()
  let cursor: string | null = null
  for (let i = 0; i < CONFIRM_PAGES; i++) {
    const page = await client.listMessages(s.external_conversation_id, cursor)
    if (page.data.some((m) => String(m.id) === s.external_message_id)) return false
    cursor = page.nextCursor
    if (!cursor) return true
    const oldest = Math.min(...page.data.map((m) => new Date(m.createdAt).getTime()))
    if (page.data.length > 0 && oldest < sentAt) return true
    if (page.data.length === 0) return false
  }
  return false
}

async function checkSends(sends: SendChecker, client: ChatbotxClient, r: RunResult, deadline: number, clock: () => number) {
  let rows: CheckableSend[]
  try {
    rows = await sends.due()
  } catch {
    r.errors.push('send check: list failed')
    return
  }
  for (const s of rows) {
    if (deadline - clock() < MIN_BUDGET_LEFT_MS) break
    let gone = false
    try {
      const msg = await client.getMessage(s.external_conversation_id, s.external_message_id, new Date(s.sent_at).toISOString())
      gone = msg === null && (await confirmedGone(client, s))
    } catch {
      continue // any error: try again next run
    }
    if (!gone) continue
    try {
      if (await sends.mark(s.external_message_id)) r.sendFailed++
    } catch {
      r.errors.push('send check: mark failed')
    }
  }
}

/**
 * A rename in ChatbotX adds no message, so the conversation pass never sees it. Each run re-reads a
 * few linked contacts (least recently checked first) and hands the name to crm_refresh_chat_contact,
 * which decides what the CRM may take. A contact ChatbotX no longer has (404) is sent with empty
 * fields so its check time still moves. Any other error: skip it, the next run tries again.
 */
async function refreshContacts(contacts: ContactRefresher, client: ChatbotxClient, r: RunResult, deadline: number, clock: () => number) {
  let ids: string[]
  try {
    ids = await contacts.due()
  } catch {
    r.errors.push('contact refresh: list failed')
    return
  }
  for (const id of ids) {
    if (deadline - clock() < MIN_BUDGET_LEFT_MS) break
    let c: CbxContact | null
    try {
      c = await client.getContact(id)
    } catch (e) {
      if (!(e instanceof NotFoundError)) continue
      c = null
    }
    try {
      if (await contacts.apply(mapContactFields(id, c))) r.namesUpdated++
    } catch {
      r.errors.push('contact refresh: apply failed')
    }
  }
}

/** Columns to write back to crm_chat_sync_state after a run. runStart anchors last_synced_at; end is for bookkeeping. */
export function nextState(state: SyncState, r: RunResult, runStart: Date, end: Date) {
  const lastSynced = state.last_synced_at === null
    ? runStart
    : r.incrementalDone && r.incrementalTo ? r.incrementalTo : null
  return {
    last_run_at: end.toISOString(),
    last_error: r.errors.length ? r.errors.join('; ').slice(0, 2000) : null,
    ...(lastSynced ? { last_synced_at: lastSynced.toISOString() } : {}),
    backfill_before: r.backfillBefore,
    backfill_done: r.backfillDone,
    updated_at: end.toISOString(),
  }
}
