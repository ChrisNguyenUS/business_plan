import type { ChipTone } from '@/lib/ui/chip-tones'

// Owner 2026-12-03: unskilled EB-3 starts once an employer is ready, so there
// is no PWD / recruitment stage. migration 021 repeats these keys in CHECKs;
// __tests__/lib/eb3/migration.test.ts keeps the two lists equal.
// 2026-12-06: ds260_submitted, dq, interview_scheduled added (migration 026); consular_interview now means "interview completed".
export const SHARED_STAGES = [
  'screening', 'contract', 'employer_match', 'perm_pending', 'perm_filed', 'perm_approved', 'i140_filed', 'i140_approved', 'waiting_pd',
] as const
export const VN_STAGES = [
  'nvc', 'ds260_submitted', 'dq', 'interview_scheduled', 'consular_interview', 'visa_issued', 'entered_us',
] as const
export const US_STAGES = ['i485_filed', 'biometrics_interview', 'green_card'] as const
export const SIDE_STAGES = ['on_hold', 'cancelled'] as const
export const EB3_STAGES = [...SHARED_STAGES, ...VN_STAGES, ...US_STAGES, ...SIDE_STAGES] as const
export type Eb3Stage = (typeof EB3_STAGES)[number]

export const EB3_PATHS = ['vn_consular', 'us_aos'] as const
export type Eb3Path = (typeof EB3_PATHS)[number]

/** Same codes as visa_bulletin_cutoffs.category on the website. */
export const EB3_CATEGORIES = ['EB3_OW', 'EB3'] as const
export type Eb3Category = (typeof EB3_CATEGORIES)[number]

export const STAGE_LABELS: Record<Eb3Stage, string> = {
  screening: 'Screening',
  contract: 'Contract signed',
  employer_match: 'Employer matched',
  perm_pending: 'Pending PERM filing',
  perm_filed: 'PERM filed',
  perm_approved: 'PERM approved',
  i140_filed: 'I-140 filed',
  i140_approved: 'I-140 approved',
  waiting_pd: 'Waiting for priority date',
  nvc: 'NVC case created',
  ds260_submitted: 'DS-260 submitted',
  dq: 'Documentarily qualified',
  interview_scheduled: 'Interview scheduled',
  consular_interview: 'Interview completed',
  visa_issued: 'Visa issued',
  entered_us: 'Entered the US',
  i485_filed: 'I-485 filed',
  biometrics_interview: 'Biometrics / interview',
  green_card: 'Green card',
  on_hold: 'On hold',
  cancelled: 'Cancelled',
}

export const PATH_LABELS: Record<Eb3Path, string> = {
  vn_consular: 'Consular processing (Vietnam)',
  us_aos: 'Adjustment of status (US)',
}
export const PATH_SHORT: Record<Eb3Path, string> = { vn_consular: 'VN', us_aos: 'US' }

export const CATEGORY_LABELS: Record<Eb3Category, string> = {
  EB3_OW: 'EB-3 Other Workers',
  EB3: 'EB-3 Skilled',
}

const has = (list: readonly string[], value: unknown) => typeof value === 'string' && list.includes(value)

export function isEb3Stage(value: unknown): value is Eb3Stage {
  return has(EB3_STAGES, value)
}
export function isEb3Path(value: unknown): value is Eb3Path {
  return has(EB3_PATHS, value)
}
export function isEb3Category(value: unknown): value is Eb3Category {
  return has(EB3_CATEGORIES, value)
}

/** Every stage a case on this path may be in, in board order. */
export function stagesForPath(path: Eb3Path): Eb3Stage[] {
  const branch = path === 'vn_consular' ? VN_STAGES : US_STAGES
  return [...SHARED_STAGES, ...branch, ...SIDE_STAGES]
}

export function isStageAllowed(path: Eb3Path, stage: Eb3Stage): boolean {
  return stagesForPath(path).includes(stage)
}

/** The path can change only while the case is not yet inside one branch. */
export function canChangePath(stage: Eb3Stage): boolean {
  return has(SHARED_STAGES, stage) || has(SIDE_STAGES, stage)
}

/** Kanban columns: the path's stages, On hold / Cancelled only when shown. */
export function kanbanStages(path: Eb3Path, showSide: boolean): Eb3Stage[] {
  return stagesForPath(path).filter((stage) => showSide || !has(SIDE_STAGES, stage))
}

const TONES: Partial<Record<Eb3Stage, ChipTone>> = {
  perm_approved: 'teal',
  i140_approved: 'teal',
  waiting_pd: 'sky',
  visa_issued: 'green',
  entered_us: 'green',
  green_card: 'green',
  on_hold: 'amber',
  cancelled: 'red',
}

export function stageTone(stage: Eb3Stage): ChipTone {
  return TONES[stage] ?? (has(SHARED_STAGES, stage) ? 'gray' : 'blue')
}
