// apps/crm/src/lib/crm/stages.ts
// Mirrors the CHECK lists of internal_app migrations 038 and 040 (tested against them).
export const STAGES = ['new', 'consulting', 'hot', 'appointment', 'deciding', 'signed', 'lost'] as const
export const OPEN_STAGES = ['new', 'consulting', 'hot', 'appointment', 'deciding'] as const
export const CHANNELS = ['call', 'messenger', 'zalo', 'in_person'] as const
export const TOPICS = ['cost', 'wait_time', 'documents', 'employer', 'location', 'dependents', 'visa_bulletin', 'other'] as const
export const LOST_REASONS = ['not_eligible', 'declined', 'no_response', 'price', 'other'] as const
export const SOURCES = ['fb_ads', 'tiktok', 'referral', 'chatbotx', 'website', 'other'] as const
export const RESIDENCES = ['vn', 'us'] as const
export const OUTCOMES = ['reached', 'no_answer', 'callback'] as const // migration 040

export type Stage = (typeof STAGES)[number]
export type OpenStage = (typeof OPEN_STAGES)[number]
export type Channel = (typeof CHANNELS)[number]
export type Topic = (typeof TOPICS)[number]
export type LostReason = (typeof LOST_REASONS)[number]
export type Source = (typeof SOURCES)[number]
export type Residence = (typeof RESIDENCES)[number]
export type Outcome = (typeof OUTCOMES)[number]

const member = <T extends string>(list: readonly T[]) => (x: unknown): x is T =>
  typeof x === 'string' && (list as readonly string[]).includes(x)

export const isStage = member(STAGES)
export const isOpenStage = member(OPEN_STAGES)
export const isChannel = member(CHANNELS)
export const isTopic = member(TOPICS)
export const isLostReason = member(LOST_REASONS)
export const isSource = member(SOURCES)
export const isResidence = member(RESIDENCES)
export const isOutcome = member(OUTCOMES)
