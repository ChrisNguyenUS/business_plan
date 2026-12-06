import { EB3_US, EB3_VN, type Eb3Path, type Eb3Stage, type MilestoneFlag, type MilestoneStatus, type PhaseKey, type PortalEb3, type PortalEb3Event } from './types';

export type MilestoneState = 'completed' | 'current' | 'upcoming';

const SIDE: Eb3Stage[] = ['on_hold', 'cancelled'];
const PHASE_ONE: Eb3Stage[] = ['screening', 'contract', 'employer_match', 'perm_filed', 'perm_approved'];
const PHASE_TWO: Eb3Stage[] = ['i140_filed', 'i140_approved'];
// Real filing / approval dates staff already keep on the case row.
const REAL_DATE = {
  perm_filed: 'perm_filed_on',
  perm_approved: 'perm_approved_on',
  i140_filed: 'i140_filed_on',
  i140_approved: 'i140_approved_on',
} as const;

export interface Phase { key: PhaseKey; stages: Eb3Stage[] }

export function phasesFor(path: Eb3Path): Phase[] {
  return [
    { key: 'employer_perm', stages: PHASE_ONE },
    { key: 'uscis', stages: PHASE_TWO },
    path === 'vn_consular' ? { key: 'nvc_consular', stages: [...EB3_VN] } : { key: 'adjustment', stages: [...EB3_US] },
  ];
}

export const milestoneStages = (path: Eb3Path): Eb3Stage[] => phasesFor(path).flatMap((p) => p.stages);

export interface Milestone {
  stage: Eb3Stage;
  phase: PhaseKey;
  state: MilestoneState;
  flag: MilestoneFlag | null;
  status: MilestoneStatus;
  completedOn: string | null;
  clientNote: string | null;
  applicable: boolean;
}

const newestFirst = (events: PortalEb3Event[]) => [...events].sort((a, b) => b.created_at.localeCompare(a.created_at));

/** The stage the case is really at: on hold / cancelled fall back to the last real stage in its history, or null. */
export function effectiveStage(eb3: Pick<PortalEb3, 'stage' | 'events'>): Eb3Stage | null {
  if (!SIDE.includes(eb3.stage)) return eb3.stage;
  const last = newestFirst(eb3.events).find((e) => e.kind === 'stage_change' && e.to_stage && !SIDE.includes(e.to_stage));
  return last?.to_stage ?? null;
}

/** Index of the reached milestone in the path's list; waiting_pd counts as I-140 approved. -1 = nothing reached. */
export function stageIndex(eb3: Pick<PortalEb3, 'stage' | 'events' | 'path'>): number {
  const list = milestoneStages(eb3.path);
  const stage = effectiveStage(eb3);
  if (!stage) return -1;
  return list.indexOf(stage === 'waiting_pd' ? 'i140_approved' : stage);
}

/** When the case last moved past this milestone, from the client-visible history. */
function movedPastDate(events: PortalEb3Event[], stage: Eb3Stage): string | null {
  const moves = events.filter((e) => e.kind === 'stage_change' && e.from_stage === stage).map((e) => e.created_at).sort();
  return moves.length ? moves[moves.length - 1] : null;
}

export function buildMilestones(eb3: PortalEb3): Milestone[] {
  const list = milestoneStages(eb3.path);
  const at = stageIndex(eb3);
  const waitingPd = effectiveStage(eb3) === 'waiting_pd';
  const cancelled = eb3.stage === 'cancelled';
  const held = eb3.stage === 'on_hold';
  const last = list.length - 1;
  const overlays = new Map(eb3.milestones.map((m) => [m.stage, m]));

  return phasesFor(eb3.path).flatMap(({ key, stages }) =>
    stages.map((stage): Milestone => {
      const i = list.indexOf(stage);
      let state: MilestoneState = 'upcoming';
      if (at >= 0) {
        if (i < at || (waitingPd && i === at)) state = 'completed';
        else if (i === at) state = cancelled ? 'upcoming' : at === last && !held ? 'completed' : 'current';
      }
      const overlay = overlays.get(stage) ?? null;
      const flag = overlay?.flag ?? null;
      let status: MilestoneStatus = state;
      if (flag === 'not_applicable') status = 'not_applicable';
      else if (state !== 'completed') {
        if (flag) status = flag;
        else if (held && state === 'current') status = 'on_hold';
      }
      const real = stage in REAL_DATE ? eb3[REAL_DATE[stage as keyof typeof REAL_DATE]] : null;
      const completedOn = state === 'completed' && status !== 'not_applicable'
        ? (overlay?.completed_on ?? real ?? movedPastDate(eb3.events, stage))
        : null;
      return { stage, phase: key, state, flag, status, completedOn, clientNote: overlay?.client_note ?? null, applicable: status !== 'not_applicable' };
    })
  );
}

export function progressCount(ms: Milestone[]): { done: number; total: number } {
  const applicable = ms.filter((m) => m.applicable);
  return { done: applicable.filter((m) => m.state === 'completed').length, total: applicable.length };
}

export interface PhaseSummary {
  key: PhaseKey;
  index: number;
  milestones: Milestone[];
  done: number;
  total: number;
  state: 'completed' | 'current' | 'upcoming';
}

const phaseKeys = (ms: Milestone[]): PhaseKey[] => [...new Set(ms.map((m) => m.phase))];

/** The phase of the current milestone; with none current, the phase of the last completed one; else the first. */
export function currentPhaseIndex(ms: Milestone[]): number {
  const keys = phaseKeys(ms);
  const current = ms.find((m) => m.state === 'current');
  if (current) return keys.indexOf(current.phase);
  const completed = ms.filter((m) => m.state === 'completed');
  return completed.length ? keys.indexOf(completed[completed.length - 1].phase) : 0;
}

export function phaseSummaries(ms: Milestone[]): PhaseSummary[] {
  const current = currentPhaseIndex(ms);
  return phaseKeys(ms).map((key, index) => {
    const items = ms.filter((m) => m.phase === key);
    const applicable = items.filter((m) => m.applicable);
    const done = applicable.filter((m) => m.state === 'completed').length;
    const total = applicable.length;
    const state = total > 0 && done === total ? 'completed' : index < current ? 'completed' : index === current ? 'current' : 'upcoming';
    return { key, index, milestones: items, done, total, state };
  });
}

/** Milestones where Manna needs something from the client; a completed milestone never counts. */
export function pendingActions(ms: Milestone[]): Milestone[] {
  return ms.filter((m) => m.status === 'action_required');
}
