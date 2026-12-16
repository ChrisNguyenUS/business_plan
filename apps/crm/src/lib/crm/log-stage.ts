import type { LostReason, Outcome } from './stages'

/**
 * The log sheet's stage picker. "signed" is not a stage change the log can make
 * (the DB refuses it); it means "log this conversation, then open convert".
 */
export function resolveLogStage(raw: string): { stage: string | null; thenConvert: boolean } {
  if (raw === 'signed') return { stage: null, thenConvert: true }
  return { stage: raw === '' ? null : raw, thenConvert: false }
}

export type FollowUpChoice = '2h' | 'tomorrow' | '3d' | '1w' | 'custom' | 'none'

/**
 * What the log form pre-fills for a call result. Từ chối / Số không hợp lệ only
 * suggest "lost": the stage changes when the user saves with it still picked.
 */
export function outcomeDefaults(outcome: Outcome): { followUp: FollowUpChoice; suggest: { stage: 'lost'; lost_reason: LostReason } | null } {
  switch (outcome) {
    case 'no_answer': return { followUp: 'tomorrow', suggest: null }
    case 'callback': return { followUp: 'custom', suggest: null }
    case 'refused': return { followUp: 'none', suggest: { stage: 'lost', lost_reason: 'declined' } }
    case 'invalid_number': return { followUp: 'none', suggest: { stage: 'lost', lost_reason: 'other' } }
    default: return { followUp: '3d', suggest: null }
  }
}

/** Nothing was said: hide topics, questions and summary. */
export function talked(outcome: Outcome): boolean {
  return outcome !== 'no_answer' && outcome !== 'invalid_number'
}
