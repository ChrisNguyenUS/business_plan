// apps/crm/src/lib/crm/db.ts
// The only file that talks to Supabase. Every function takes the client, so
// pages and actions decide which one (server, per request) is used.
import type { SupabaseClient } from '@supabase/supabase-js'
import { dbErrorMessage } from './errors'
import { withScheme } from './validate'
import { normalizePhone } from './phone'
import type { ConvertInput, ConvertResult, Interaction, InteractionInput, Prospect, ProspectInput, Result, StageChange, StageEvent, TeamMember } from './types'
import { vi } from '@/i18n/vi'

export type { TeamMember }

/** Rows a page loads at most. One more is fetched to know whether we cut. */
export const LIST_CAP = 2000

const PROSPECT_COLUMNS =
  'id, full_name, phone, email, facebook_name, facebook_url, birth_year, city, state_region, residence, has_spouse, children_ages, source, source_detail, stage, appointment_at, lost_reason, lost_note, owner_id, notes, next_follow_up_on, last_contacted_at, last_attempt_at, last_inbound_at, stage_changed_at, converted_client_id, converted_eb3_case_id, created_at'

export async function getTeam(client: SupabaseClient): Promise<TeamMember[]> {
  const { data, error } = await client.rpc('crm_team')
  if (error) throw error
  return (data ?? []) as TeamMember[]
}

export async function getMe(client: SupabaseClient): Promise<TeamMember | null> {
  const { data } = await client.auth.getClaims()
  const id = data?.claims?.sub
  if (!id) return null
  return (await getTeam(client)).find((m) => m.id === id) ?? null
}

/** Newest prospects first, at most LIST_CAP; truncated tells the page to say so. */
export async function listProspects(client: SupabaseClient): Promise<{ rows: Prospect[]; truncated: boolean }> {
  const { data, error } = await client.from('crm_prospects').select(PROSPECT_COLUMNS).order('created_at', { ascending: false }).limit(LIST_CAP + 1)
  if (error) throw error
  const rows = (data ?? []) as Prospect[]
  return { rows: rows.slice(0, LIST_CAP), truncated: rows.length > LIST_CAP }
}

export async function getProspectDetail(client: SupabaseClient, id: string): Promise<{ prospect: Prospect; interactions: Interaction[]; events: StageEvent[] } | null> {
  const [p, i, e] = await Promise.all([
    client.from('crm_prospects').select(PROSPECT_COLUMNS).eq('id', id).maybeSingle(),
    client.from('crm_interactions').select('id, prospect_id, outcome, occurred_at, duration_minutes, channel, topics, customer_questions, notes_to_remember, author_id, created_at').eq('prospect_id', id).order('occurred_at', { ascending: false }),
    client.from('crm_stage_events').select('id, prospect_id, from_stage, to_stage, author_id, created_at').eq('prospect_id', id).order('created_at', { ascending: false }),
  ])
  if (p.error) throw p.error
  if (i.error) throw i.error
  if (e.error) throw e.error
  if (!p.data) return null
  return { prospect: p.data as Prospect, interactions: (i.data ?? []) as Interaction[], events: (e.data ?? []) as StageEvent[] }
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

export async function updateProspect(client: SupabaseClient, id: string, patch: Partial<ProspectInput>): Promise<Result<null>> {
  const { data, error } = await client.from('crm_prospects').update(patch).eq('id', id).select('id')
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
  })
  if (error) return { ok: false, error: dbErrorMessage(error) }
  return { ok: true, value: data as ConvertResult }
}
