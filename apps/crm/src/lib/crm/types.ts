// apps/crm/src/lib/crm/types.ts
import type { Channel, LostReason, Outcome, Residence, Source, Stage, Topic } from './stages'

export type Result<T> =
  | { ok: true; value: T }
  | { ok: false; error: string; fieldErrors?: Record<string, string> }

export type TeamMember = { id: string; full_name: string | null; role: 'admin' | 'sales' }

/** Hand-entered columns of crm_prospects (the only ones authenticated may write). */
export type ProspectInput = {
  full_name: string
  phone: string | null
  email: string | null
  facebook_name: string | null
  facebook_url: string | null
  birth_year: number | null
  city: string | null
  state_region: string | null
  residence: Residence | null
  has_spouse: boolean
  children_ages: number[]
  source: Source | null
  source_detail: string | null
  owner_id: string | null
  notes: string | null
}

export type Prospect = ProspectInput & {
  id: string
  stage: Stage
  appointment_at: string | null
  lost_reason: LostReason | null
  lost_note: string | null
  next_follow_up_on: string | null // 'YYYY-MM-DD', Chicago calendar date
  last_contacted_at: string | null // newest outcome = reached
  last_attempt_at: string | null // newest of any outcome
  last_inbound_at: string | null
  stage_changed_at: string
  converted_client_id: string | null
  converted_eb3_case_id: string | null
  created_at: string
}

export type InteractionInput = {
  outcome: Outcome
  next_follow_up_on: string | null
  occurred_at: string
  duration_minutes: number | null
  channel: Channel
  topics: Topic[]
  customer_questions: string | null
  notes_to_remember: string | null
}

/** next_follow_up_on lives on the prospect, not on the interaction row. */
export type Interaction = Omit<InteractionInput, 'next_follow_up_on'> & { id: string; prospect_id: string; author_id: string | null; created_at: string }

export type StageChange =
  | { stage: 'new' | 'consulting' | 'hot' | 'deciding' }
  | { stage: 'appointment'; appointment_at: string | null }
  | { stage: 'lost'; lost_reason: LostReason; lost_note: string | null }

export type StageEvent = { id: string; prospect_id: string; from_stage: Stage | null; to_stage: Stage; author_id: string | null; created_at: string }

export type ConvertInput = { first_name: string; last_name: string; dob: string; path: 'vn_consular' | 'us_aos' }

/** crm_convert_prospect (039). eb3_case_id is null when a reused client has no EB-3 case left. */
export type ConvertResult = { client_id: string; eb3_case_id: string | null; already: boolean }
