// apps/crm/src/lib/crm/types.ts
import type { CallStats } from './calls'
import type { Channel, FollowUpStatus, LostReason, Outcome, Residence, Service, Source, Stage, TimeZone, Topic } from './stages'

export type Result<T> =
  | { ok: true; value: T }
  | { ok: false; error: string; fieldErrors?: Record<string, string> }

export type TeamMember = { id: string; full_name: string | null; role: 'admin' | 'sales' }

/** The signed-in staff member, with their own time zone (profiles.timezone, 041). */
export type Me = TeamMember & { timezone: TimeZone }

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
  /** 055. Admin only: undefined = leave the column alone (the DB default is 'eb3'). */
  service?: Service
  owner_id: string | null
  notes: string | null
}

/** One child in crm_prospects.children (045). dob preferred; age only when dob is unknown. */
export type ChildEntry = { name: string | null; dob: string | null; age: number | null }

/** The cards of the prospect page that save on their own. Notes have their own action (saveNotes). */
export type ProspectSection = 'contact' | 'source' | 'family'

/** Fields one section save may write; children is kept apart from ProspectInput (older paths write children_ages). */
export type ProspectSectionPatch = Partial<Omit<ProspectInput, 'owner_id' | 'notes' | 'children_ages'>> & { children?: ChildEntry[] }

/** crm_prospect_edits (045): one saved change of the customer fields. from/to are the raw column values. */
export type ProspectEdit = { id: string; prospect_id: string; changes: { field: string; from: unknown; to: unknown }[]; author_id: string | null; created_at: string }

export type Prospect = ProspectInput & {
  service: Service
  children: ChildEntry[]
  id: string
  stage: Stage
  appointment_at: string | null
  lost_reason: LostReason | null
  lost_note: string | null
  next_follow_up_on: string | null // 'YYYY-MM-DD', Chicago date of the open follow-up (041: derived)
  next_follow_up_at?: string | null // due_at of the open follow-up (041)
  notes_updated_at?: string | null
  notes_updated_by?: string | null
  last_contacted_at: string | null // newest outcome = reached
  last_attempt_at: string | null // newest of any outcome
  last_inbound_at: string | null
  last_outbound_at?: string | null // 046: newest message we or the bot sent
  last_human_reply_at?: string | null // 046: newest reply by a person (bots do not count)
  stage_changed_at: string
  converted_client_id: string | null
  converted_eb3_case_id: string | null
  created_at: string
  /** Not a column: only listProspectsWithCalls fills it. */
  calls?: CallStats
}

/** A follow-up set while logging: exact due time (ISO) + optional next step. */
export type FollowUpInput = { due_at: string; next_action: string | null }

export type InteractionInput = {
  outcome: Outcome
  next_follow_up_on: string | null // legacy date (AI assistant); 09:00 in the user's zone
  follow_up?: FollowUpInput | null // 041; wins over next_follow_up_on
  occurred_at: string
  duration_minutes: number | null
  channel: Channel
  topics: Topic[]
  customer_questions: string | null
  summary?: string | null
  notes_to_remember: string | null
}

/** Follow-up fields live on crm_follow_ups, not on the interaction row. */
export type Interaction = Omit<InteractionInput, 'next_follow_up_on' | 'follow_up'> & {
  id: string
  prospect_id: string
  author_id: string | null
  created_at: string
  edited_by?: string | null
  updated_at?: string
}

/** crm_follow_ups (041). At most one 'open' per prospect. */
export type FollowUpTask = {
  id: string
  prospect_id: string
  due_at: string
  next_action: string | null
  assigned_to: string | null
  status: FollowUpStatus
  source_interaction_id: string | null
  created_by: string | null
  created_at: string
  closed_by: string | null
  closed_at: string | null
}

/** crm_note_revisions: the notes text before the change made at edited_at. */
export type NoteRevision = { id: string; prospect_id: string; notes: string | null; edited_by: string | null; edited_at: string }

/** crm_interaction_revisions: the interaction as it was before the edit made at edited_at. */
export type InteractionRevision = { id: string; interaction_id: string; snapshot: Partial<Interaction>; edited_by: string | null; edited_at: string }

export type StageChange =
  | { stage: 'new' | 'consulting' | 'hot' | 'deciding' }
  | { stage: 'appointment'; appointment_at: string | null }
  | { stage: 'lost'; lost_reason: LostReason; lost_note: string | null }

/** crm_owner_events (042): who a prospect was assigned to, logged on change. */
export type OwnerEvent = { id: string; prospect_id: string; from_owner: string | null; to_owner: string | null; author_id: string | null; created_at: string }

export type StageEvent = { id: string; prospect_id: string; from_stage: Stage | null; to_stage: Stage; author_id: string | null; created_at: string }

/** One family member filed with the applicant (043 → eb3_dependents). */
export type DependentInput = { first_name: string; middle_name: string | null; last_name: string; relation: 'spouse' | 'child'; dob: string | null }

export type ConvertInput = { first_name: string; last_name: string; dob: string | null; path: 'vn_consular' | 'us_aos'; dependents: DependentInput[] }

/** crm_convert_prospect (039). eb3_case_id is null when a reused client has no EB-3 case left. */
export type ConvertResult = { client_id: string; eb3_case_id: string | null; already: boolean }

/** crm_messages (046/047): one chat message, read-only here. */
export type ChatMessage = {
  id: string
  external_conversation_id: string
  channel: string
  direction: 'in' | 'out'
  sender_type: 'contact' | 'bot' | 'user' | 'api' | 'system'
  sent_by: string | null
  body: string | null
  attachments: { type?: string; url?: string }[] | null
  sent_at: string
  /** 051: the channel rejected a CRM send (null = not failed). */
  delivery_failed_at?: string | null
}
