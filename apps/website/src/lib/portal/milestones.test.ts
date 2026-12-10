import { describe, expect, it } from 'vitest';
import { buildMilestones, currentPhaseIndex, effectiveStage, milestoneStages, pendingActions, phaseSummaries, progressCount } from './milestones';
import { eb3Case } from './test-fixtures';
import type { PortalEb3, PortalEb3Event, PortalMilestone } from './types';

const move = (from: PortalEb3Event['from_stage'], to: PortalEb3Event['to_stage'], at: string): PortalEb3Event => ({ kind: 'stage_change', from_stage: from, to_stage: to, body: null, created_at: at });
const overlay = (o: Partial<PortalMilestone> & Pick<PortalMilestone, 'stage'>): PortalMilestone => ({ flag: null, completed_on: null, client_note: null, updated_at: '2026-12-06T00:00:00Z', ...o });
const states = (over: Partial<PortalEb3> = {}) => buildMilestones(eb3Case(over));

describe('milestoneStages', () => {
  it('lists the 15 consular milestones and the 11 adjustment milestones', () => {
    expect(milestoneStages('vn_consular')).toEqual(['screening', 'contract', 'employer_match', 'perm_pending', 'perm_filed', 'perm_approved', 'i140_filed', 'i140_approved', 'nvc', 'ds260_submitted', 'dq', 'interview_scheduled', 'consular_interview', 'visa_issued', 'entered_us']);
    expect(milestoneStages('us_aos')).toHaveLength(11);
  });
  it('puts the third phase under the right name for each path', () => {
    expect([...new Set(states({ path: 'vn_consular' }).map((m) => m.phase))]).toEqual(['employer_perm', 'uscis', 'nvc_consular']);
    expect([...new Set(states({ path: 'us_aos' }).map((m) => m.phase))]).toEqual(['employer_perm', 'uscis', 'adjustment']);
  });
});

describe('buildMilestones states', () => {
  it('marks the stage and what is behind it completed, the next one current, the rest upcoming', () => {
    const ms = states({ stage: 'perm_filed' });
    expect(ms.filter((m) => m.state === 'completed').map((m) => m.stage)).toEqual(['screening', 'contract', 'employer_match', 'perm_pending', 'perm_filed']);
    expect(ms.find((m) => m.state === 'current')?.stage).toBe('perm_approved');
    expect(ms.filter((m) => m.state === 'upcoming')).toHaveLength(9);
  });

  it('shows an employer match as done, with preparing PERM in progress', () => {
    const ms = states({ stage: 'employer_match' });
    expect(ms.find((m) => m.stage === 'employer_match')?.state).toBe('completed');
    expect(ms.find((m) => m.state === 'current')?.stage).toBe('perm_pending');
  });

  it('treats waiting for priority date as I-140 approved and done, with nothing current', () => {
    const ms = states({ stage: 'waiting_pd' });
    expect(ms.filter((m) => m.state === 'completed')).toHaveLength(8);
    expect(ms.some((m) => m.state === 'current')).toBe(false);
    expect(progressCount(ms)).toEqual({ done: 8, total: 15 });
  });

  it('completes everything when the last milestone of the path is reached', () => {
    expect(progressCount(states({ stage: 'entered_us' }))).toEqual({ done: 15, total: 15 });
    expect(progressCount(states({ path: 'us_aos', stage: 'green_card' }))).toEqual({ done: 11, total: 11 });
  });

  it('freezes an on-hold case at its last real stage and marks the next one on hold', () => {
    const events = [move('perm_filed', 'on_hold', '2026-11-20T15:00:00Z'), move('employer_match', 'perm_filed', '2026-11-02T15:00:00Z')];
    const ms = states({ stage: 'on_hold', events });
    const current = ms.find((m) => m.state === 'current');
    expect(current?.stage).toBe('perm_approved');
    expect(current?.status).toBe('on_hold');
    expect(ms.find((m) => m.stage === 'perm_filed')?.state).toBe('completed');
    expect(effectiveStage(eb3Case({ stage: 'on_hold', events }))).toBe('perm_filed');
  });

  it('shows no current milestone for a cancelled case', () => {
    const events = [move('perm_filed', 'cancelled', '2026-11-20T15:00:00Z'), move('employer_match', 'perm_filed', '2026-11-02T15:00:00Z')];
    const ms = states({ stage: 'cancelled', events });
    expect(ms.some((m) => m.state === 'current')).toBe(false);
    expect(ms.filter((m) => m.state === 'completed').map((m) => m.stage)).toEqual(['screening', 'contract', 'employer_match', 'perm_pending']);
  });

  it('does not crash and shows nothing reached for on hold with no history', () => {
    const ms = states({ stage: 'on_hold', events: [] });
    expect(ms.every((m) => m.state === 'upcoming')).toBe(true);
    expect(progressCount(ms)).toEqual({ done: 0, total: 15 });
    expect(currentPhaseIndex(ms)).toBe(0);
  });
});

describe('overlay flags', () => {
  it('shows a flag on the current milestone and keeps its state', () => {
    const m = states({ stage: 'perm_filed', milestones: [overlay({ stage: 'perm_approved', flag: 'waiting_government', client_note: 'DOL is reviewing' })] }).find((x) => x.stage === 'perm_approved');
    expect(m).toMatchObject({ state: 'current', status: 'waiting_government', clientNote: 'DOL is reviewing' });
  });

  it('lets a completed milestone stay completed even if it still has a flag', () => {
    const m = states({ stage: 'perm_filed', milestones: [overlay({ stage: 'screening', flag: 'action_required' })] }).find((x) => x.stage === 'screening');
    expect(m?.status).toBe('completed');
  });

  it('treats an all-null overlay row (staff cleared it) exactly like no overlay row', () => {
    const cleared = [overlay({ stage: 'screening' }), overlay({ stage: 'perm_filed' }), overlay({ stage: 'ds260_submitted' })];
    const base = { stage: 'perm_filed' as const, perm_filed_on: '2026-11-02', events: [move('contract', 'employer_match', '2026-10-10T12:00:00Z')] };
    expect(states({ ...base, milestones: cleared })).toEqual(states({ ...base, milestones: [] }));
    expect(states({ ...base, stage: 'on_hold', milestones: cleared })).toEqual(states({ ...base, stage: 'on_hold', milestones: [] }));
  });

  it('removes a not-applicable milestone from the count', () => {
    const ms = states({ stage: 'interview_scheduled', milestones: [overlay({ stage: 'dq', flag: 'not_applicable' })] });
    const dq = ms.find((m) => m.stage === 'dq');
    expect(dq).toMatchObject({ status: 'not_applicable', applicable: false });
    expect(progressCount(ms)).toEqual({ done: 11, total: 14 });
  });

  it('collects the action-required milestones, current or upcoming, never completed ones', () => {
    const ms = states({ stage: 'perm_filed', milestones: [overlay({ stage: 'screening', flag: 'action_required' }), overlay({ stage: 'perm_filed', flag: 'action_required' }), overlay({ stage: 'perm_approved', flag: 'action_required' }), overlay({ stage: 'ds260_submitted', flag: 'action_required' })] });
    expect(pendingActions(ms).map((m) => m.stage)).toEqual(['perm_approved', 'ds260_submitted']);
  });
});

describe('completion dates', () => {
  it('prefers the staff date, then the real filing date, then the move past the milestone', () => {
    const events = [move('contract', 'employer_match', '2026-10-10T12:00:00Z')];
    const ms = states({
      stage: 'i140_filed', perm_filed_on: '2026-11-02', events,
      milestones: [overlay({ stage: 'perm_filed', completed_on: '2026-11-05' })],
    });
    const by = Object.fromEntries(ms.map((m) => [m.stage, m.completedOn]));
    expect(by.perm_filed).toBe('2026-11-05');
    expect(by.contract).toBe('2026-10-10T12:00:00Z');
    expect(by.screening).toBeNull();
    expect(by.i140_filed).toBeNull();
    expect(states({ stage: 'i140_filed', perm_filed_on: '2026-11-02' }).find((m) => m.stage === 'perm_filed')?.completedOn).toBe('2026-11-02');
  });

  it('uses the latest move past a milestone when the case went back and forth', () => {
    const events = [
      move('contract', 'perm_filed', '2026-11-20T00:00:00Z'),
      move('perm_filed', 'contract', '2026-11-10T00:00:00Z'),
      move('contract', 'perm_filed', '2026-11-01T00:00:00Z'),
    ];
    const ms = states({ stage: 'perm_filed', events });
    expect(ms.find((m) => m.stage === 'contract')?.completedOn).toBe('2026-11-20T00:00:00Z');
    expect(ms.find((m) => m.stage === 'perm_filed')).toMatchObject({ state: 'completed', completedOn: '2026-11-20T00:00:00Z' });
  });

  it('dates a milestone by the move that resumed the case, not by the day it was paused', () => {
    const events = [
      move('employer_match', 'perm_filed', '2026-11-25T00:00:00Z'),
      move('on_hold', 'employer_match', '2026-11-20T00:00:00Z'),
      move('contract', 'on_hold', '2026-11-01T00:00:00Z'),
      move('screening', 'contract', '2026-10-01T00:00:00Z'),
    ];
    const by = Object.fromEntries(states({ stage: 'perm_filed', events }).map((m) => [m.stage, m.completedOn]));
    expect(by.contract).toBe('2026-11-20T00:00:00Z');
    expect(by.screening).toBe('2026-10-01T00:00:00Z');
    expect(by.employer_match).toBe('2026-11-25T00:00:00Z');
  });

  it('dates the milestone a paused case reached by the move onto it, not by the pause', () => {
    const events = [move('contract', 'on_hold', '2026-11-01T00:00:00Z'), move('screening', 'contract', '2026-10-01T00:00:00Z')];
    const ms = states({ stage: 'on_hold', events });
    expect(ms.find((m) => m.stage === 'contract')).toMatchObject({ state: 'completed', completedOn: '2026-10-01T00:00:00Z' });
    expect(ms.find((m) => m.stage === 'employer_match')).toMatchObject({ state: 'current', status: 'on_hold', completedOn: null });
    expect(ms.find((m) => m.stage === 'screening')?.completedOn).toBe('2026-10-01T00:00:00Z');
  });

  it('ignores a move back to an earlier milestone when dating the one it left', () => {
    const events = [move('perm_filed', 'contract', '2026-11-10T00:00:00Z')];
    expect(states({ stage: 'contract', events }).find((m) => m.stage === 'perm_filed')?.completedOn).toBeNull();
  });

  it('dates I-140 approved by the move to waiting for the priority date', () => {
    const events = [move('i140_approved', 'waiting_pd', '2026-12-01T00:00:00Z')];
    expect(states({ stage: 'waiting_pd', events }).find((m) => m.stage === 'i140_approved')?.completedOn).toBe('2026-12-01T00:00:00Z');
  });

  it('gives the same answers when events arrive oldest first', () => {
    const newestFirst = [move('perm_filed', 'on_hold', '2026-11-20T15:00:00Z'), move('contract', 'perm_filed', '2026-11-10T15:00:00Z'), move('screening', 'contract', '2026-11-02T15:00:00Z')];
    const oldestFirst = [...newestFirst].reverse();
    expect(effectiveStage(eb3Case({ stage: 'on_hold', events: oldestFirst }))).toBe('perm_filed');
    expect(states({ stage: 'on_hold', events: oldestFirst })).toEqual(states({ stage: 'on_hold', events: newestFirst }));
    const resumed = [move('screening', 'contract', '2026-11-02T15:00:00Z'), move('contract', 'on_hold', '2026-11-05T15:00:00Z'), move('on_hold', 'employer_match', '2026-11-08T15:00:00Z')];
    expect(states({ stage: 'employer_match', events: resumed }).find((m) => m.stage === 'contract')?.completedOn).toBe('2026-11-08T15:00:00Z');
  });

  it('never gives a date to a milestone that is not completed', () => {
    expect(states({ stage: 'screening', perm_filed_on: '2026-11-02' }).find((m) => m.stage === 'perm_filed')?.completedOn).toBeNull();
  });
});

describe('phases', () => {
  it('summarises each phase and finds the current one', () => {
    const ms = states({ stage: 'i140_filed' });
    expect(currentPhaseIndex(ms)).toBe(1);
    expect(phaseSummaries(ms).map((p) => [p.key, p.state, p.done, p.total])).toEqual([
      ['employer_perm', 'completed', 6, 6], ['uscis', 'current', 1, 2], ['nvc_consular', 'upcoming', 0, 7],
    ]);
  });
  it('keeps the USCIS phase current while waiting for the priority date', () => {
    expect(currentPhaseIndex(states({ stage: 'waiting_pd' }))).toBe(1);
  });
  it('starts at phase one for a brand-new case', () => {
    expect(currentPhaseIndex(states({ stage: 'screening' }))).toBe(0);
  });
});
