// apps/crm/src/lib/crm/db.ts
// The only file that talks to Supabase. Every function takes the client, so
// pages and actions decide which one (server, per request) is used.
import type { BulkPatch } from '@/lib/crm/bulk'
import type { StatFollowUp, StatInteraction, StatProspect, StatStageEvent } from './overview/metrics'
import type { ReportMessage } from './reports/chat-metrics'
import type { ReportEvent, ReportInteraction, ReportProspect } from './reports/metrics'
import type { SupabaseClient } from '@supabase/supabase-js'
import { dbErrorMessage } from './errors'
import { withScheme } from './validate'
import { ilikePattern, type InboxLink, type InboxProspect, type SearchHit } from './chat-inbox'
import { callStats } from './calls'
import { normalizePhone } from './phone'
import type { ChatMessage, ConvertInput, ConvertResult, FollowUpTask, Interaction, InteractionInput, InteractionRevision, Me, NoteRevision, OwnerEvent, Prospect, ProspectEdit, ProspectInput, ProspectSectionPatch, Result, StageChange, StageEvent, TeamMember } from './types'
import { isTimeZone, type TimeZone } from './stages'
import { vi } from '@/i18n/vi'

export type { TeamMember }

/** Rows a page loads at most. One more is fetched to know whether we cut. */
export const LIST_CAP = 2000

const PROSPECT_COLUMNS =
  'id, full_name, phone, email, facebook_name, facebook_url, birth_year, city, state_region, residence, has_spouse, children_ages, children, source, source_detail, service, stage, appointment_at, lost_reason, lost_note, owner_id, notes, next_follow_up_on, next_follow_up_at, notes_updated_at, notes_updated_by, last_contacted_at, last_attempt_at, last_inbound_at, last_outbound_at, last_human_reply_at, stage_changed_at, converted_client_id, converted_eb3_case_id, created_at'

export async function getTeam(client: SupabaseClient): Promise<TeamMember[]> {
  const { data, error } = await client.rpc('crm_team')
  if (error) throw error
  return (data ?? []) as TeamMember[]
}

export const DEFAULT_TIMEZONE: TimeZone = 'America/Chicago'

/**
 * The caller, with their own time zone (profiles RLS shows a user their own row).
 * `loadTeam` lets a page reuse a team list it already reads (lib/auth/session.ts).
 */
export async function getMe(client: SupabaseClient, loadTeam: () => Promise<TeamMember[]> = () => getTeam(client)): Promise<Me | null> {
  const { data } = await client.auth.getClaims()
  const id = data?.claims?.sub
  if (!id) return null
  const [team, profile] = await Promise.all([
    loadTeam(),
    client.from('profiles').select('timezone').eq('id', id).maybeSingle(),
  ])
  const member = team.find((m) => m.id === id)
  if (!member) return null
  const tz = (profile.data as { timezone?: string } | null)?.timezone
  return { ...member, timezone: isTimeZone(tz) ? tz : DEFAULT_TIMEZONE }
}

export async function setMyTimezoneRpc(client: SupabaseClient, tz: TimeZone): Promise<Result<null>> {
  const { error } = await client.rpc('crm_set_my_timezone', { p_timezone: tz })
  if (error) return { ok: false, error: dbErrorMessage(error) }
  return { ok: true, value: null }
}

/** Newest prospects first, at most LIST_CAP; truncated tells the page to say so. */
export async function listProspects(client: SupabaseClient): Promise<{ rows: Prospect[]; truncated: boolean }> {
  const { data, error } = await client.from('crm_prospects').select(PROSPECT_COLUMNS).order('created_at', { ascending: false }).limit(LIST_CAP + 1)
  if (error) throw error
  const rows = (data ?? []) as Prospect[]
  return { rows: rows.slice(0, LIST_CAP), truncated: rows.length > LIST_CAP }
}

/**
 * listProspects plus each customer's phone call counts, for the customer list. The calls are embedded in
 * the same request, so the page makes no extra trip to the database.
 */
export async function listProspectsWithCalls(client: SupabaseClient): Promise<{ rows: Prospect[]; truncated: boolean }> {
  const { data, error } = await client
    .from('crm_prospects')
    .select(`${PROSPECT_COLUMNS}, calls:crm_interactions!crm_interactions_prospect_id_fkey(channel, outcome)`)
    .eq('calls.channel', 'call')
    .order('created_at', { ascending: false })
    .limit(LIST_CAP + 1)
  if (error) throw error
  const rows = (data ?? []) as unknown as (Omit<Prospect, 'calls'> & { calls: Pick<Interaction, 'channel' | 'outcome'>[] })[]
  return { rows: rows.slice(0, LIST_CAP).map((r) => ({ ...r, calls: callStats(r.calls) })), truncated: rows.length > LIST_CAP }
}

const INTERACTION_COLUMNS =
  'id, prospect_id, outcome, occurred_at, duration_minutes, channel, topics, customer_questions, summary, notes_to_remember, author_id, edited_by, created_at, updated_at'
const FOLLOW_UP_COLUMNS =
  'id, prospect_id, due_at, next_action, assigned_to, status, source_interaction_id, created_by, created_at, closed_by, closed_at'

export type ProspectDetail = {
  prospect: Prospect
  interactions: Interaction[]
  events: StageEvent[]
  ownerEvents: OwnerEvent[]
  followUps: FollowUpTask[]
  noteRevisions: NoteRevision[]
  interactionRevisions: InteractionRevision[]
  edits: ProspectEdit[]
}

export async function getProspectDetail(client: SupabaseClient, id: string): Promise<ProspectDetail | null> {
  const [p, i, e, f, n, r, o, x] = await Promise.all([
    client.from('crm_prospects').select(PROSPECT_COLUMNS).eq('id', id).maybeSingle(),
    client.from('crm_interactions').select(INTERACTION_COLUMNS).eq('prospect_id', id).order('occurred_at', { ascending: false }),
    client.from('crm_stage_events').select('id, prospect_id, from_stage, to_stage, author_id, created_at').eq('prospect_id', id).order('created_at', { ascending: false }),
    client.from('crm_follow_ups').select(FOLLOW_UP_COLUMNS).eq('prospect_id', id).order('created_at', { ascending: false }),
    client.from('crm_note_revisions').select('id, prospect_id, notes, edited_by, edited_at').eq('prospect_id', id).order('edited_at', { ascending: false }),
    client.from('crm_interaction_revisions').select('id, interaction_id, snapshot, edited_by, edited_at, crm_interactions!inner(prospect_id)').eq('crm_interactions.prospect_id', id).order('edited_at', { ascending: false }),
    client.from('crm_owner_events').select('id, prospect_id, from_owner, to_owner, author_id, created_at').eq('prospect_id', id).order('created_at', { ascending: false }),
    client.from('crm_prospect_edits').select('id, prospect_id, changes, author_id, created_at').eq('prospect_id', id).order('created_at', { ascending: false }),
  ])
  for (const q of [p, i, e, f, n, r, o, x]) if (q.error) throw q.error
  if (!p.data) return null
  return {
    prospect: p.data as Prospect,
    interactions: (i.data ?? []) as Interaction[],
    events: (e.data ?? []) as StageEvent[],
    ownerEvents: (o.data ?? []) as OwnerEvent[],
    edits: (x.data ?? []) as ProspectEdit[],
    followUps: (f.data ?? []) as FollowUpTask[],
    noteRevisions: (n.data ?? []) as NoteRevision[],
    interactionRevisions: ((r.data ?? []) as InteractionRevision[]).map(({ id, interaction_id, snapshot, edited_by, edited_at }) => ({ id, interaction_id, snapshot, edited_by, edited_at })),
  }
}

/** Every open follow-up (at most one per prospect), soonest first. */
export async function listOpenFollowUps(client: SupabaseClient): Promise<FollowUpTask[]> {
  const { data, error } = await client.from('crm_follow_ups').select(FOLLOW_UP_COLUMNS).eq('status', 'open').order('due_at').limit(LIST_CAP)
  if (error) throw error
  return (data ?? []) as FollowUpTask[]
}

/** dueAt null = "Không hẹn": cancels the open follow-up. */
export async function scheduleFollowUpRpc(client: SupabaseClient, prospectId: string, dueAt: string | null, nextAction: string | null): Promise<Result<{ id: string | null }>> {
  const { data, error } = await client.rpc('crm_schedule_follow_up', { p_prospect_id: prospectId, p_due_at: dueAt, p_next_action: nextAction })
  if (error) return { ok: false, error: dbErrorMessage(error) }
  return { ok: true, value: { id: (data as string | null) ?? null } }
}

export async function completeFollowUpRpc(client: SupabaseClient, followUpId: string): Promise<Result<null>> {
  const { error } = await client.rpc('crm_complete_follow_up', { p_follow_up_id: followUpId })
  if (error) return { ok: false, error: dbErrorMessage(error) }
  return { ok: true, value: null }
}

/** Author (or admin, by RLS) edits a logged conversation; the 041 trigger keeps the old version. */
export async function updateInteraction(
  client: SupabaseClient,
  id: string,
  patch: Pick<InteractionInput, 'outcome' | 'occurred_at' | 'duration_minutes' | 'channel' | 'topics' | 'customer_questions' | 'notes_to_remember'> & { summary: string | null },
): Promise<Result<null>> {
  const { data, error } = await client.from('crm_interactions').update(patch).eq('id', id).select('id')
  if (error) return { ok: false, error: dbErrorMessage(error) }
  if (!data || (data as unknown[]).length === 0) return { ok: false, error: vi.errors.forbidden }
  return { ok: true, value: null }
}

/** Inline "Ghi chú khách hàng" save; the 041 trigger keeps the old text. */
export async function updateNotes(client: SupabaseClient, id: string, notes: string | null): Promise<Result<null>> {
  return updateProspect(client, id, { notes })
}

/** Newest "khách hỏi gì" per prospect, from the crm_last_questions view (040). */
export async function lastQuestions(client: SupabaseClient): Promise<Map<string, string>> {
  const { data, error } = await client.from('crm_last_questions').select('prospect_id, customer_questions').limit(LIST_CAP + 1)
  if (error) throw error
  return new Map(((data ?? []) as { prospect_id: string; customer_questions: string }[]).map((r) => [r.prospect_id, r.customer_questions]))
}

type Dupe = { id: string; full_name: string }

/** Plain .eq() / .ilike() filters (no hand-built filter strings), merged by id. */
export async function findDuplicates(client: SupabaseClient, phone: string | null, facebookUrl: string | null, excludeId: string | null, email: string | null = null): Promise<Dupe[]> {
  const digits = normalizePhone(phone)
  const url = facebookUrl?.trim() ? withScheme(facebookUrl.trim()) : null
  const mail = email?.trim().toLowerCase() || null
  const by = async (column: 'phone_normalized' | 'facebook_url' | 'email', value: string) => {
    const base = client.from('crm_prospects').select('id, full_name')
    // Email: case-insensitive exact match; escape LIKE wildcards so "a_b@x" does not match "axb@x".
    let q = column === 'email' ? base.ilike(column, value.replace(/[\\%_]/g, (c) => `\\${c}`)) : base.eq(column, value)
    if (excludeId) q = q.neq('id', excludeId)
    const { data, error } = await q.limit(5)
    if (error) throw error
    return (data ?? []) as Dupe[]
  }
  const found = (await Promise.all([digits ? by('phone_normalized', digits) : [], url ? by('facebook_url', url) : [], mail ? by('email', mail) : []])).flat()
  return [...new Map(found.map((d) => [d.id, d])).values()]
}

export async function insertProspect(client: SupabaseClient, input: ProspectInput): Promise<Result<{ id: string }>> {
  const { data, error } = await client.from('crm_prospects').insert(input).select('id').single()
  if (error) return { ok: false, error: dbErrorMessage(error) }
  return { ok: true, value: { id: (data as { id: string }).id } }
}

export async function updateProspect(client: SupabaseClient, id: string, patch: Partial<ProspectInput> | ProspectSectionPatch): Promise<Result<null>> {
  const { data, error } = await client.from('crm_prospects').update(patch).eq('id', id).select('id')
  if (error) return { ok: false, error: dbErrorMessage(error) }
  if (!data || (data as unknown[]).length === 0) return { ok: false, error: vi.errors.notFound }
  return { ok: true, value: null }
}

const BULK_CHUNK = 100 // ids travel in the URL

/** The same change on many prospects. Triggers log each row (owner, edits) and move its open follow-up. */
export async function updateProspects(client: SupabaseClient, ids: string[], patch: BulkPatch): Promise<Result<{ changed: number }>> {
  let changed = 0
  const stop = (why: string) => ({ ok: false as const, error: changed ? vi.bulk.partial(changed, ids.length, why) : why })
  for (let i = 0; i < ids.length; i += BULK_CHUNK) {
    const { data, error } = await client.from('crm_prospects').update(patch).in('id', ids.slice(i, i + BULK_CHUNK)).select('id')
    if (error) return stop(dbErrorMessage(error))
    changed += ((data ?? []) as unknown[]).length
  }
  // Deleted meanwhile, or refused by RLS (which filters rows instead of raising).
  return changed === ids.length ? { ok: true, value: { changed } } : stop(vi.errors.notFound)
}

export async function deleteProspectRow(client: SupabaseClient, id: string): Promise<Result<null>> {
  const { data, error } = await client.from('crm_prospects').delete().eq('id', id).select('id')
  if (error) return { ok: false, error: dbErrorMessage(error) }
  if (!data || (data as unknown[]).length === 0) return { ok: false, error: vi.errors.notFound }
  return { ok: true, value: null }
}

export async function claimRpc(client: SupabaseClient, id: string): Promise<Result<null>> {
  const { error } = await client.rpc('crm_claim_prospect', { p_prospect_id: id })
  if (error) return { ok: false, error: dbErrorMessage(error) }
  return { ok: true, value: null }
}

export async function applyStageChange(client: SupabaseClient, id: string, change: StageChange): Promise<Result<null>> {
  const patch: Record<string, unknown> = { stage: change.stage, lost_reason: null, lost_note: null }
  if (change.stage === 'appointment') patch.appointment_at = change.appointment_at
  if (change.stage === 'lost') {
    patch.lost_reason = change.lost_reason
    patch.lost_note = change.lost_note
  }
  const { data, error } = await client.from('crm_prospects').update(patch).eq('id', id).select('id')
  if (error) return { ok: false, error: dbErrorMessage(error) }
  if (!data || (data as unknown[]).length === 0) return { ok: false, error: vi.errors.notFound }
  return { ok: true, value: null }
}

export async function logInteractionRpc(client: SupabaseClient, prospectId: string, input: InteractionInput, change: StageChange | null): Promise<Result<{ id: string }>> {
  const { data, error } = await client.rpc('crm_log_interaction', { p_prospect_id: prospectId, p_interaction: input, p_stage: change })
  if (error) return { ok: false, error: dbErrorMessage(error) }
  return { ok: true, value: { id: data as string } }
}

export async function convertRpc(client: SupabaseClient, prospectId: string, input: ConvertInput): Promise<Result<ConvertResult>> {
  const { data, error } = await client.rpc('crm_convert_prospect', {
    p_prospect_id: prospectId, p_first_name: input.first_name, p_last_name: input.last_name, p_dob: input.dob, p_path: input.path,
    // Only sent when there are dependents, so the call still matches the
    // 5-argument function (039) until 043 is on the database.
    ...(input.dependents.length ? { p_dependents: input.dependents } : {}),
  })
  if (error) return { ok: false, error: dbErrorMessage(error) }
  return { ok: true, value: data as ConvertResult }
}

// ── Chat (046/047, read-only) ────────────────────────────────────────────────

const MESSAGE_COLUMNS = 'id, external_conversation_id, channel, direction, sender_type, sent_by, body, attachments, sent_at, delivery_failed_at'
const THREAD_LIMIT = 500
const ID_CHUNK = 100 // ids per .in() filter, to keep the request URL short

/** A prospect's chat, newest `limit` messages (via crm_channel_links), oldest first. Empty when not linked or on error (the page still renders). */
export async function listProspectMessages(client: SupabaseClient, prospectId: string, limit = THREAD_LIMIT): Promise<ChatMessage[]> {
  const links = await client.from('crm_channel_links').select('id').eq('prospect_id', prospectId)
  if (links.error) return logChatError(links.error)
  const linkIds = ((links.data ?? []) as { id: string }[]).map((l) => l.id)
  if (linkIds.length === 0) return []
  const { data, error } = await client.from('crm_messages').select(MESSAGE_COLUMNS).in('channel_link_id', linkIds).order('sent_at', { ascending: false }).limit(limit)
  if (error) return logChatError(error)
  return ((data ?? []) as ChatMessage[]).reverse()
}

/** Error code only: message text and bodies never reach the logs. */
function logChatError(error: unknown): never[] {
  console.error('crm chat read failed', (error as { code?: string } | null)?.code ?? 'unknown')
  return []
}

type Snip = { body: string | null; hasAttachment: boolean }
export type LatestChat = {
  conversationId: string
  channel: string
  last: Snip // newest message of any sender
  inbound: Snip | null // newest message from the customer
}

type EmbeddedMessage = { external_conversation_id: string; channel: string; body: string | null; attachments: unknown[] | null; sent_at: string }
const snip = (m: EmbeddedMessage): Snip => ({ body: m.body, hasAttachment: (m.attachments?.length ?? 0) > 0 })

/**
 * Per prospect: the newest conversation (id, channel, newest message) and the
 * customer's newest message, for the Today rows. One query per chunk of ids;
 * each link embeds just its newest message and newest inbound message, so busy
 * chats cannot crowd out quiet ones. On error: an empty map (rows show no
 * snippet or button).
 */
export async function latestChats(client: SupabaseClient, prospectIds: string[]): Promise<Map<string, LatestChat>> {
  const out = new Map<string, LatestChat>()
  const newest = new Map<string, string>() // prospect -> sent_at of its newest message
  const newestIn = new Map<string, string>()
  const cols = 'external_conversation_id, channel, body, attachments, sent_at'
  for (let i = 0; i < prospectIds.length; i += ID_CHUNK) {
    const { data, error } = await client
      .from('crm_channel_links')
      .select(`prospect_id, last:crm_messages(${cols}), inbound:crm_messages(${cols})`)
      .in('prospect_id', prospectIds.slice(i, i + ID_CHUNK))
      .eq('inbound.direction', 'in')
      .is('last.delivery_failed_at', null)
      .order('sent_at', { ascending: false, referencedTable: 'last' })
      .limit(1, { referencedTable: 'last' })
      .order('sent_at', { ascending: false, referencedTable: 'inbound' })
      .limit(1, { referencedTable: 'inbound' })
    if (error) {
      logChatError(error)
      return new Map()
    }
    for (const l of (data ?? []) as unknown as { prospect_id: string; last: EmbeddedMessage[]; inbound: EmbeddedMessage[] }[]) {
      const m = l.last?.[0]
      const inb = l.inbound?.[0]
      const cur = out.get(l.prospect_id)
      if (m && (!cur || m.sent_at > (newest.get(l.prospect_id) ?? ''))) {
        newest.set(l.prospect_id, m.sent_at)
        out.set(l.prospect_id, { conversationId: m.external_conversation_id, channel: m.channel, last: snip(m), inbound: cur?.inbound ?? null })
      }
      if (inb && inb.sent_at > (newestIn.get(l.prospect_id) ?? '')) {
        newestIn.set(l.prospect_id, inb.sent_at)
        const now = out.get(l.prospect_id)
        if (now) now.inbound = snip(inb)
      }
    }
  }
  return out
}

// ── Trang Chat (step E1) ─────────────────────────────────────────────────────

const INBOX_PROSPECT_COLUMNS = 'id, full_name, phone, facebook_name, stage, owner_id, stage_changed_at, last_inbound_at, last_human_reply_at'
/** Newest matching messages read for one search; more than this and the page says the list is cut. */
export const SEARCH_HIT_CAP = 1000

type RawInboxLink = {
  id: string
  prospect: InboxProspect | InboxProspect[] | null
  last: (EmbeddedMessage & { direction: 'in' | 'out'; sender_type: ChatMessage['sender_type']; sent_by: string | null })[] | null
}

/**
 * Every ChatbotX conversation (one crm_channel_links row each) with its customer and newest non-failed
 * message, read in pages of 1000 (at most STATS_CAP links; `truncated` says so). Only that one message
 * per link is read (never the thread), so cost grows with the number of customers, not messages.
 * With a search `q`, also the newest matching message per link: one ilike query on crm_messages.body,
 * newest SEARCH_HIT_CAP matches. Any failure: empty lists and `failed` (the page still renders).
 */
export async function chatInboxData(client: SupabaseClient, q: string | null): Promise<{ links: InboxLink[]; hits: Map<string, SearchHit>; truncated: boolean; hitsTruncated: boolean; hitsFailed: boolean; failed: boolean }> {
  try {
    const cols = 'external_conversation_id, channel, direction, sender_type, sent_by, body, attachments, sent_at'
    const [links, hitRows] = await Promise.all([
      readAll<RawInboxLink>((a, b) =>
        client.from('crm_channel_links').select(`id, prospect:crm_prospects(${INBOX_PROSPECT_COLUMNS}), last:crm_messages(${cols})`)
          .eq('provider', 'chatbotx')
          .is('last.delivery_failed_at', null)
          .order('sent_at', { ascending: false, referencedTable: 'last' })
          .limit(1, { referencedTable: 'last' })
          .order('id').range(a, b)),
      q
        ? client.from('crm_messages').select('channel_link_id, body, sent_at').ilike('body', ilikePattern(q)).is('delivery_failed_at', null)
            .order('sent_at', { ascending: false }).limit(SEARCH_HIT_CAP + 1)
        : Promise.resolve({ data: [] as unknown[], error: null }),
    ])
    // A failed message search only drops the message hits; name and phone matches still work.
    if (hitRows.error) logChatError(hitRows.error)
    const hitsFailed = !!hitRows.error
    const out: InboxLink[] = []
    for (const l of links.rows) {
      const p = Array.isArray(l.prospect) ? l.prospect[0] : l.prospect
      if (!p) continue
      const m = l.last?.[0]
      out.push({
        linkId: l.id,
        prospect: p,
        last: m ? { channel: m.channel, conversationId: m.external_conversation_id, direction: m.direction, sender_type: m.sender_type, sent_by: m.sent_by, body: m.body, sent_at: m.sent_at, hasAttachment: (m.attachments?.length ?? 0) > 0 } : null,
      })
    }
    const hitList = (hitsFailed ? [] : hitRows.data ?? []) as { channel_link_id: string; body: string; sent_at: string }[]
    const hits = new Map<string, SearchHit>()
    for (const h of hitList.slice(0, SEARCH_HIT_CAP)) if (!hits.has(h.channel_link_id)) hits.set(h.channel_link_id, { body: h.body, sentAt: h.sent_at })
    return { links: out, hits, truncated: links.truncated, hitsTruncated: hitList.length > SEARCH_HIT_CAP, hitsFailed, failed: false }
  } catch (error) {
    logChatError(error)
    return { links: [], hits: new Map(), truncated: false, hitsTruncated: false, hitsFailed: false, failed: true }
  }
}

// ── Tổng quan (dashboard) ────────────────────────────────────────────────────
// Read in pages of 1000 (the PostgREST row cap) on the server only; the page
// turns them into a few aggregates, so no customer list reaches the browser.

const PAGE = 1000
const STATS_CAP = 20_000

async function readAll<T>(page: (from: number, to: number) => PromiseLike<{ data: unknown; error: unknown }>): Promise<{ rows: T[]; truncated: boolean }> {
  const rows: T[] = []
  for (let from = 0; from < STATS_CAP; from += PAGE) {
    const { data, error } = await page(from, from + PAGE - 1)
    if (error) throw error
    const chunk = (data ?? []) as T[]
    rows.push(...chunk)
    if (chunk.length < PAGE) return { rows, truncated: false }
  }
  return { rows, truncated: true }
}

const STAT_PROSPECT_COLUMNS =
  'id, full_name, phone, stage, source, owner_id, created_at, created_by, converted_eb3_case_id, appointment_at, next_follow_up_on, next_follow_up_at, last_contacted_at, last_attempt_at, last_inbound_at'

/** Everything the overview needs, for [start, end). Interactions, stage changes and follow-ups are limited to that window. */
/** `prevStart`: stage events are read from there, for the "Đã ký" comparison with the previous period. */
export async function overviewData(client: SupabaseClient, start: Date, end: Date, prevStart: Date = start) {
  const s = start.toISOString()
  const e = end.toISOString()
  const ps = prevStart.toISOString()
  const [prospects, interactions, events, followUps] = await Promise.all([
    readAll<StatProspect>((a, b) => client.from('crm_prospects').select(STAT_PROSPECT_COLUMNS).order('id').range(a, b)),
    readAll<StatInteraction>((a, b) =>
      client.from('crm_interactions').select('id, prospect_id, author_id, occurred_at, outcome').gte('occurred_at', s).lt('occurred_at', e).order('id').range(a, b)),
    readAll<StatStageEvent>((a, b) =>
      client.from('crm_stage_events').select('id, prospect_id, from_stage, to_stage, author_id, created_at').gte('created_at', ps).lt('created_at', e).order('id').range(a, b)),
    readAll<StatFollowUp>((a, b) =>
      client.from('crm_follow_ups').select('id, prospect_id, status, due_at, created_by, created_at, closed_by, closed_at')
        .or(`and(created_at.gte.${s},created_at.lt.${e}),and(closed_at.gte.${s},closed_at.lt.${e})`).order('id').range(a, b)),
  ])
  return {
    prospects: prospects.rows,
    interactions: interactions.rows,
    events: events.rows,
    followUps: followUps.rows,
    truncated: prospects.truncated || interactions.truncated || events.truncated || followUps.truncated,
  }
}

// ── Báo cáo ──────────────────────────────────────────────────────────────────

/**
 * Customers created in [start, end), every stage change since start (a
 * customer's changes all come after it was created), and conversations in the
 * window. Server only; the page sends aggregates to the browser.
 */
export async function reportsData(client: SupabaseClient, start: Date, end: Date) {
  const s = start.toISOString()
  const e = end.toISOString()
  const [prospects, events, interactions] = await Promise.all([
    readAll<ReportProspect>((a, b) =>
      client.from('crm_prospects').select('id, stage, source, owner_id, lost_reason, created_at').gte('created_at', s).lt('created_at', e).order('id').range(a, b)),
    readAll<ReportEvent>((a, b) =>
      client.from('crm_stage_events').select('id, prospect_id, to_stage, created_at').gte('created_at', s).order('id').range(a, b)),
    readAll<ReportInteraction>((a, b) =>
      client.from('crm_interactions').select('id, prospect_id, author_id, occurred_at, outcome, topics').gte('occurred_at', s).lt('occurred_at', e).order('id').range(a, b)),
  ])
  return {
    prospects: prospects.rows,
    events: events.rows,
    interactions: interactions.rows,
    truncated: prospects.truncated || events.truncated || interactions.truncated,
  }
}

/** Look-back before the range start (to know when a run really began) and look-ahead after the end (a run may be answered later). */
const REPLY_LOOKAHEAD_MS = 7 * 86_400_000

type RawReportMessage = {
  external_conversation_id: string; direction: ReportMessage['direction']; sender_type: ReportMessage['sender_type']
  sent_by: string | null; sent_at: string; delivery_failed_at: string | null
  link: { prospect: { owner_id: string | null } | { owner_id: string | null }[] | null } | { prospect: unknown }[] | null
}

/**
 * Message metadata (never the body) for [start - 7 days, end + 7 days), oldest first, paged 1000 at a time, STATS_CAP
 * at most (a cut keeps the earliest rows, flagged by `truncated`); the owner of each conversation's customer comes along through the link. Any failure:
 * no rows and `failed` (the card says so; the rest of the report still renders).
 */
export async function reportMessages(client: SupabaseClient, start: Date, end: Date): Promise<{ rows: ReportMessage[]; truncated: boolean; failed: boolean }> {
  try {
    const lower = new Date(start.getTime() - REPLY_LOOKAHEAD_MS).toISOString()
    const upper = new Date(end.getTime() + REPLY_LOOKAHEAD_MS).toISOString()
    const raw = await readAll<RawReportMessage>((a, b) =>
      client.from('crm_messages')
        .select('id, external_conversation_id, direction, sender_type, sent_by, sent_at, delivery_failed_at, link:crm_channel_links(prospect:crm_prospects(owner_id))')
        .gte('sent_at', lower).lt('sent_at', upper).order('sent_at').order('id').range(a, b))
    const first = <T,>(v: T | T[] | null | undefined): T | null => (Array.isArray(v) ? (v[0] ?? null) : (v ?? null))
    const rows = raw.rows.map((m): ReportMessage => {
      const link = first(m.link as { prospect: unknown } | { prospect: unknown }[] | null)
      const prospect = first(link?.prospect as { owner_id: string | null } | { owner_id: string | null }[] | null | undefined)
      return {
        conversation: m.external_conversation_id, direction: m.direction, sender_type: m.sender_type, sent_by: m.sent_by,
        sent_at: m.sent_at, failed: m.delivery_failed_at !== null, owner_id: prospect?.owner_id ?? null,
      }
    })
    return { rows, truncated: raw.truncated, failed: false }
  } catch (error) {
    logChatError(error)
    return { rows: [], truncated: false, failed: true }
  }
}
