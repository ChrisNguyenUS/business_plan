// Orchestration of one sync run. All I/O is injected so it can be tested.
import { type ChatbotxClient, type CbxContact, PermanentError, TransientError } from './chatbotx.ts'
import {
  buildPayloads,
  incrementalWindow,
  mapChannel,
  mapContact,
  mapMessage,
  messageCutoff,
  nextBackfillWindow,
  type IngestMessage,
  type IngestPayload,
  type SyncState,
  type Window,
} from './map.ts'

export class InvalidInputError extends Error {}
/** Returns {inserted, created_prospect}. Throws InvalidInputError for crm_ingest_invalid, anything else = transient. */
export type Ingest = (p: IngestPayload) => Promise<{ inserted: number; created_prospect: boolean }>

export interface RunResult {
  conversations: number
  inserted: number
  created_prospects: number
  skipped: number
  errors: string[]
  incrementalDone: boolean // true when there was none to do, or it finished
  backfillDone: boolean // new value
  backfillBefore: string | null // new value
  partial: boolean
}

type WindowOutcome = { finished: boolean; seen: number }

export async function runSync(a: {
  client: ChatbotxClient
  ingest: Ingest
  state: SyncState
  now: Date
  budgetMs: number
  clock?: () => number
}): Promise<RunResult> {
  const { client, ingest, state, now } = a
  const clock = a.clock ?? Date.now
  const deadline = clock() + a.budgetMs
  const r: RunResult = {
    conversations: 0, inserted: 0, created_prospects: 0, skipped: 0, errors: [],
    incrementalDone: true, backfillDone: state.backfill_done, backfillBefore: state.backfill_before, partial: false,
  }
  const contacts = new Map<string, CbxContact | null>()
  const seen = new Set<string>()
  const fullHistory = !state.backfill_done // until backfill finishes, never cut message paging short

  async function processConversation(conv: Awaited<ReturnType<ChatbotxClient['listConversations']>>['data'][number], win: Window) {
    const cutoff = fullHistory ? null : messageCutoff(win).getTime()
    const mapped: IngestMessage[] = []
    let cursor: string | null = null
    do {
      const page = await client.listMessages(conv.id, cursor)
      for (const m of page.data) {
        const x = mapMessage(m)
        if (x) mapped.push(x)
      }
      cursor = page.nextCursor
      if (cutoff !== null && page.data.length > 0 && page.data.every((m) => new Date(m.createdAt).getTime() < cutoff)) break
    } while (cursor)
    if (mapped.length === 0) {
      r.skipped++
      return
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
  }

  async function processWindow(win: Window): Promise<WindowOutcome> {
    let cursor: string | null = null
    let count = 0
    do {
      const page = await client.listConversations({ from: win.from.toISOString(), to: win.to.toISOString(), cursor })
      for (const conv of page.data) {
        if (seen.has(conv.id)) continue
        seen.add(conv.id)
        count++
        if (clock() > deadline) return { finished: false, seen: count }
        try {
          await processConversation(conv, win)
          r.conversations++
        } catch (e) {
          if (e instanceof InvalidInputError || e instanceof PermanentError) {
            r.skipped++
            r.errors.push(`conversation ${conv.id}: ${e instanceof InvalidInputError ? 'invalid' : e.message}`)
          } else {
            throw e
          }
        }
      }
      cursor = page.nextCursor
    } while (cursor)
    return { finished: true, seen: count }
  }

  async function guarded(win: Window): Promise<WindowOutcome> {
    try {
      return await processWindow(win)
    } catch (e) {
      if (e instanceof TransientError) {
        r.errors.push(e.message)
        return { finished: false, seen: 0 }
      }
      throw e
    }
  }

  const inc = incrementalWindow(state, now)
  if (inc) {
    r.incrementalDone = (await guarded(inc)).finished
    if (!r.incrementalDone) r.partial = true
  }
  const back = r.partial ? null : nextBackfillWindow(state, now)
  if (back) {
    const o = await guarded(back)
    if (!o.finished) r.partial = true
    else if (o.seen === 0) r.backfillDone = true
    else r.backfillBefore = back.from.toISOString()
  }
  return r
}

/** Columns to write back to crm_chat_sync_state after a run. */
export function nextState(state: SyncState, r: RunResult, now: Date) {
  const advance = state.last_synced_at === null || r.incrementalDone
  return {
    last_run_at: now.toISOString(),
    last_error: r.errors.length ? r.errors.join('; ').slice(0, 2000) : null,
    last_synced_at: advance ? now.toISOString() : state.last_synced_at,
    backfill_before: r.backfillBefore,
    backfill_done: r.backfillDone,
    updated_at: now.toISOString(),
  }
}
