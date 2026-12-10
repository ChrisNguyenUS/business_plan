import { describe, expect, it } from 'vitest';
import { clientTodos, eb3Track, formatDay, isCaseDone, isEb3Done, isJobDone, jobProgress, hasPortalMenu } from './model';
import { parsePortalData, type PortalJob, type PortalStep } from './types';
import { eb3Case } from './test-fixtures';

const step = (o: Partial<PortalStep>): PortalStep => ({
  id: 's', position: 1, title_en: 'Send passport', title_vi: 'Gửi passport', owner: 'client', status: 'todo', client_note: null, description_en: null, description_vi: null, completed_at: null, ...o,
});
const job = (o: Partial<PortalJob>): PortalJob => ({
  id: 'j', service_type: 'business', template_key: null, title_en: null, title_vi: null, status: 'in_progress', updated_at: '2026-12-01T00:00:00Z', steps: [], ...o,
});

describe('clientTodos', () => {
  it('keeps unfinished client steps of unfinished jobs', () => {
    const j = job({ steps: [
      step({ id: 'a' }), step({ id: 'b', status: 'waiting_client' }), step({ id: 'c', status: 'done' }),
      step({ id: 'd', owner: 'manna' }), step({ id: 'e', status: 'in_progress' }),
    ] });
    expect(clientTodos([j, job({ id: 'k', status: 'complete', steps: [step({ id: 'z' })] })]).map((t) => t.step.id)).toEqual(['a', 'b', 'e']);
  });
});

describe('progress and completion', () => {
  it('counts done and skipped steps', () => {
    expect(jobProgress([step({ status: 'done' }), step({ status: 'skipped' }), step({})])).toEqual({ done: 2, total: 3 });
  });
  it('knows when each record type is finished', () => {
    expect(isJobDone(job({ status: 'complete' }))).toBe(true);
    expect(isEb3Done({ stage: 'green_card' })).toBe(true);
    expect(isEb3Done({ stage: 'on_hold' })).toBe(false);
    expect(isCaseDone({ status: 'denied' })).toBe(true);
    expect(isCaseDone({ status: 'rfe_issued' })).toBe(false);
  });
});

describe('eb3Track', () => {
  it('marks the reached stage and those before it done, the next one current', () => {
    const t = eb3Track('us_aos', 'i140_filed');
    expect(t.map((s) => s.stage)).toEqual(['screening', 'contract', 'employer_match', 'perm_pending', 'perm_filed', 'perm_approved', 'i140_filed', 'i140_approved', 'waiting_pd', 'i485_filed', 'biometrics_interview', 'green_card']);
    expect(t[6].state).toBe('done');
    expect(t[7].state).toBe('current');
    expect(t[8].state).toBe('upcoming');
  });
  it('has no current step while on hold or cancelled', () => {
    expect(eb3Track('vn_consular', 'on_hold').some((s) => s.state === 'current')).toBe(false);
    expect(eb3Track('vn_consular', 'cancelled').some((s) => s.state === 'current')).toBe(false);
  });
});

describe('parsePortalData', () => {
  it('turns anything that is not the expected shape into empty lists', () => {
    expect(parsePortalData(null)).toEqual({ clients: [], jobs: [], eb3: [], cases: [] });
    expect(parsePortalData({ jobs: 'x', clients: [{ id: 'c', first_name: 'An' }] })).toEqual({ clients: [{ id: 'c', first_name: 'An' }], jobs: [], eb3: [], cases: [] });
  });
});

describe('formatDay', () => {
  it('shows a date-only value on the same calendar day in both languages', () => {
    expect(formatDay('2026-03-01', 'en')).toBe('Mar 1, 2026');
    expect(formatDay('2026-03-01', 'vi')).toBe('01/03/2026');
    expect(formatDay(null, 'en')).toBeNull();
  });
});

describe('hasPortalMenu', () => {
  it('is true for an EB-3 case or any job, false otherwise', () => {
    expect(hasPortalMenu({ eb3: [], jobs: [] })).toBe(false);
    expect(hasPortalMenu({ eb3: [], jobs: [job({})] })).toBe(true);
    expect(hasPortalMenu({ eb3: [eb3Case()], jobs: [] })).toBe(true);
  });
});
