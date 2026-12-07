import { describe, expect, it } from 'vitest';
import { EB3_STAGES, EB3_VN, normalizeEb3, parsePortalData } from './types';

describe('stages', () => {
  it('has the seven consular stages in order and 20 stages in all', () => {
    expect([...EB3_VN]).toEqual(['nvc', 'ds260_submitted', 'dq', 'interview_scheduled', 'consular_interview', 'visa_issued', 'entered_us']);
    expect(EB3_STAGES).toHaveLength(20);
  });
});

describe('normalizeEb3', () => {
  it('fills every missing fact with null and every list with []', () => {
    const e = normalizeEb3({ id: 'e1', stage: 'contract', path: 'us_aos' });
    expect(e).not.toBeNull();
    expect(e).toMatchObject({ id: 'e1', stage: 'contract', path: 'us_aos', wage_unit: null, dependents_count: 0, milestones: [], events: [], soc_code: null, hours_per_week: null, embassy: null });
  });

  it('keeps real values and ignores wrong types', () => {
    const e = normalizeEb3({ id: 'e1', stage: 'dq', path: 'vn_consular', wage_amount: 15, wage_unit: 'hour', hours_per_week: 'forty', perm_case_number: 'A-1', dependents_count: 3, embassy: '' });
    expect(e).toMatchObject({ wage_amount: 15, wage_unit: 'hour', hours_per_week: null, perm_case_number: 'A-1', dependents_count: 3, embassy: null });
  });

  it('drops a case with an unknown stage or no id', () => {
    expect(normalizeEb3({ id: 'e1', stage: 'nope' })).toBeNull();
    expect(normalizeEb3({ stage: 'contract' })).toBeNull();
    expect(normalizeEb3('x')).toBeNull();
  });

  it('defaults an unknown path to the consular path', () => {
    expect(normalizeEb3({ id: 'e1', stage: 'contract', path: 'mars' })?.path).toBe('vn_consular');
  });

  it('keeps valid milestones and events, drops malformed ones', () => {
    const e = normalizeEb3({
      id: 'e1', stage: 'dq',
      milestones: [
        { stage: 'dq', flag: 'waiting_government', completed_on: null, client_note: 'Hi', updated_at: '2026-12-06T00:00:00Z' },
        { stage: 'nope', flag: null },
        { stage: 'nvc', flag: 'shrug', client_note: '' },
      ],
      events: [
        { kind: 'stage_change', from_stage: 'nvc', to_stage: 'dq', body: null, created_at: '2026-12-01T00:00:00Z' },
        { kind: 'milestone_update', body: 'x', created_at: '2026-12-01T00:00:00Z' },
        { kind: 'note', body: 'Hello', created_at: '2026-12-02T00:00:00Z' },
        { kind: 'note', body: 'No date' },
      ],
    });
    expect(e?.milestones).toEqual([
      { stage: 'dq', flag: 'waiting_government', completed_on: null, client_note: 'Hi', updated_at: '2026-12-06T00:00:00Z' },
      { stage: 'nvc', flag: null, completed_on: null, client_note: null, updated_at: '' },
    ]);
    expect(e?.events.map((x) => x.kind)).toEqual(['stage_change', 'note']);
  });

  it('never carries an internal note, even if one is sent', () => {
    const e = normalizeEb3({ id: 'e1', stage: 'dq', milestones: [{ stage: 'dq', flag: null, client_note: 'ok', internal_note: 'SECRET' }] });
    expect(JSON.stringify(e)).not.toContain('SECRET');
    expect(JSON.stringify(e)).not.toContain('internal_note');
  });
});

describe('parsePortalData with EB-3 cases', () => {
  it('normalizes each case and skips unusable ones', () => {
    const data = parsePortalData({ eb3: [{ id: 'e1', stage: 'contract' }, { id: 'e2', stage: 'bogus' }, 7] });
    expect(data.eb3.map((e) => e.id)).toEqual(['e1']);
  });
});

describe('parsePortalData job steps', () => {
  const rawStep = { id: 's1', position: 1, title_en: 'File LLC', title_vi: 'Nộp LLC', owner: 'manna', status: 'done', client_note: null };
  const rawJob = (steps: unknown[]) => ({
    jobs: [{ id: 'j1', service_type: 'business', template_key: 'tx_llc', title_en: 'LLC', title_vi: 'LLC', status: 'in_progress', updated_at: '2026-12-01T00:00:00Z', steps }],
  });

  it('reads the explanation and the done date of a step', () => {
    const data = parsePortalData(rawJob([{ ...rawStep, description_en: 'We file with Texas.', description_vi: 'Chúng tôi nộp cho Texas.', completed_at: '2026-12-03T15:00:00Z' }]));
    expect(data.jobs[0].steps[0]).toMatchObject({ description_en: 'We file with Texas.', description_vi: 'Chúng tôi nộp cho Texas.', completed_at: '2026-12-03T15:00:00Z' });
  });

  it('fills null when an old payload has no such keys', () => {
    const step = parsePortalData(rawJob([rawStep])).jobs[0].steps[0];
    expect(step.description_en).toBeNull();
    expect(step.description_vi).toBeNull();
    expect(step.completed_at).toBeNull();
    expect(step.title_en).toBe('File LLC');
  });

  it('drops non-string values and tolerates a job without steps', () => {
    const step = parsePortalData(rawJob([{ ...rawStep, description_en: 42, description_vi: '', completed_at: {} }])).jobs[0].steps[0];
    expect([step.description_en, step.description_vi, step.completed_at]).toEqual([null, null, null]);
    const noSteps = parsePortalData({ jobs: [{ id: 'j2', status: 'open' }] }).jobs[0];
    expect(noSteps.steps).toEqual([]);
  });

  it('skips jobs without a string id', () => {
    const jobs = parsePortalData({ jobs: [null, { status: 'open' }, { id: 'j2', status: 'open' }] }).jobs;
    expect(jobs.map((j) => j.id)).toEqual(['j2']);
  });
});
