// apps/crm/src/lib/crm/stages.ts
// Mirrors the CHECK lists of internal_app migrations 038, 040 and 041 (tested against them).
export const STAGES = ['new', 'consulting', 'hot', 'appointment', 'deciding', 'signed', 'lost'] as const
export const OPEN_STAGES = ['new', 'consulting', 'hot', 'appointment', 'deciding'] as const
export const CHANNELS = ['call', 'messenger', 'zalo', 'in_person'] as const
export const TOPICS = ['cost', 'wait_time', 'documents', 'employer', 'location', 'dependents', 'visa_bulletin', 'other'] as const
export const LOST_REASONS = ['not_eligible', 'declined', 'no_response', 'price', 'other_service', 'other'] as const // 052, widened from 038
export const SOURCES = ['fb_ads', 'tiktok', 'referral', 'chatbotx', 'website', 'chris_fb', 'other'] as const
export const SERVICES = ['eb3', 'tax', 'bao_lanh', 'insurance'] as const // 055; new customers default to 'eb3'
export const RESIDENCES = ['vn', 'us'] as const
export const OUTCOMES = ['reached', 'no_answer', 'callback', 'refused', 'invalid_number'] as const // 040, widened in 041
export const FOLLOW_UP_STATUSES = ['open', 'done', 'rescheduled', 'canceled'] as const // 041
export const TIMEZONES = ['America/Chicago', 'America/New_York', 'America/Denver', 'America/Los_Angeles', 'Asia/Ho_Chi_Minh'] as const // 041

export type Stage = (typeof STAGES)[number]
export type OpenStage = (typeof OPEN_STAGES)[number]
export type Channel = (typeof CHANNELS)[number]
export type Topic = (typeof TOPICS)[number]
export type LostReason = (typeof LOST_REASONS)[number]
export type Source = (typeof SOURCES)[number]
/** Sources staff can pick. 'chatbotx' stays a valid stored value but is no longer offered (owner 2026-12-21: ChatbotX leads = Quảng cáo FB, 056). */
export const PICKABLE_SOURCES = SOURCES.filter((s) => s !== 'chatbotx')
export type Service = (typeof SERVICES)[number]
export type Residence = (typeof RESIDENCES)[number]
export type Outcome = (typeof OUTCOMES)[number]
export type FollowUpStatus = (typeof FOLLOW_UP_STATUSES)[number]
export type TimeZone = (typeof TIMEZONES)[number]

const member = <T extends string>(list: readonly T[]) => (x: unknown): x is T =>
  typeof x === 'string' && (list as readonly string[]).includes(x)

export const isStage = member(STAGES)
export const isOpenStage = member(OPEN_STAGES)
export const isChannel = member(CHANNELS)
export const isTopic = member(TOPICS)
export const isLostReason = member(LOST_REASONS)
export const isSource = member(SOURCES)
export const isResidence = member(RESIDENCES)
export const isService = member(SERVICES)
export const isOutcome = member(OUTCOMES)
export const isTimeZone = member(TIMEZONES)
