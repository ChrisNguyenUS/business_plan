import type { Result } from '@/lib/jobs/types'
import { parseDeadline, type FieldReader } from '@/lib/jobs/validation'
import { SHARED_STAGES, US_STAGES, VN_STAGES, isEb3Stage, type Eb3Path, type Eb3Stage } from './stages'

export const MILESTONE_FLAGS = ['waiting_government', 'action_required', 'on_hold', 'not_applicable'] as const
export type MilestoneFlag = (typeof MILESTONE_FLAGS)[number]

export const FLAG_LABELS: Record<MilestoneFlag, string> = {
  waiting_government: 'Waiting for government',
  action_required: 'Action required',
  on_hold: 'On hold',
  not_applicable: 'Not applicable',
}

export const MAX_MILESTONE_NOTE = 2000

export interface Eb3Milestone {
  stage: Eb3Stage
  flag: MilestoneFlag | null
  completed_on: string | null
  client_note: string | null
  internal_note: string | null
  updated_at: string
}

export interface MilestoneInput {
  stage: Eb3Stage
  flag: MilestoneFlag | null
  completedOn: string | null
  clientNote: string | null
  internalNote: string | null
}

const MILESTONE_STAGE_SET = new Set<string>([
  ...SHARED_STAGES.filter((s) => s !== 'waiting_pd'),
  ...VN_STAGES,
  ...US_STAGES,
])

/** The stages that are milestones on this path, in order (waiting_pd and the side stages are not). */
export function milestoneStages(path: Eb3Path): Eb3Stage[] {
  return [...SHARED_STAGES.filter((s) => s !== 'waiting_pd'), ...(path === 'vn_consular' ? VN_STAGES : US_STAGES)]
}

/**
 * Where a milestone sits relative to the case's stage, as the client portal
 * shows it: the reached stage is done and the next one is current (stage names
 * are past events). On hold / cancelled reach nothing here.
 */
export function milestoneState(path: Eb3Path, stage: Eb3Stage, key: Eb3Stage): 'done' | 'current' | 'upcoming' {
  const list = milestoneStages(path)
  const i = list.indexOf(key)
  if (stage === 'waiting_pd') return i <= list.indexOf('i140_approved') ? 'done' : 'upcoming'
  const at = list.indexOf(stage)
  if (at === -1) return 'upcoming'
  return i <= at ? 'done' : i === at + 1 ? 'current' : 'upcoming'
}

const fail = (error: string): { ok: false; error: string } => ({ ok: false, error })
const text = (form: FieldReader, name: string) => {
  const value = form.get(name)
  return typeof value === 'string' ? value : ''
}

function note(raw: string, label: string): Result<string | null> {
  const value = raw.trim()
  if (value === '') return { ok: true, value: null }
  if (value.length > MAX_MILESTONE_NOTE) return fail(`The ${label} is too long (at most ${MAX_MILESTONE_NOTE} characters).`)
  return { ok: true, value }
}

export function parseMilestone(form: FieldReader): Result<MilestoneInput> {
  const stage = text(form, 'stage')
  if (!isEb3Stage(stage) || !MILESTONE_STAGE_SET.has(stage)) return fail('Unknown milestone.')
  const flagRaw = text(form, 'flag')
  if (flagRaw !== '' && !(MILESTONE_FLAGS as readonly string[]).includes(flagRaw)) return fail('Unknown status.')
  const completed = parseDeadline(text(form, 'completed_on'))
  if (!completed.ok) return fail('Completed date must be a real date.')
  const clientNote = note(text(form, 'client_note'), 'client note')
  if (!clientNote.ok) return clientNote
  const internalNote = note(text(form, 'internal_note'), 'internal note')
  if (!internalNote.ok) return internalNote
  return {
    ok: true,
    value: {
      stage,
      flag: flagRaw === '' ? null : (flagRaw as MilestoneFlag),
      completedOn: completed.value,
      clientNote: clientNote.value,
      internalNote: internalNote.value,
    },
  }
}

/** One audit line: names what changed, never the text of a note. Empty = nothing changed. */
export function describeMilestoneChange(prev: Eb3Milestone | null, next: MilestoneInput): string {
  const parts: string[] = []
  if ((prev?.flag ?? null) !== next.flag) parts.push(next.flag ? `status: ${FLAG_LABELS[next.flag]}` : 'status cleared')
  if ((prev?.completed_on ?? null) !== next.completedOn) {
    parts.push(next.completedOn ? `completed on ${next.completedOn}` : 'completed date cleared')
  }
  if ((prev?.client_note ?? null) !== next.clientNote) parts.push('client note updated')
  if ((prev?.internal_note ?? null) !== next.internalNote) parts.push('internal note updated')
  return parts.join(', ')
}
