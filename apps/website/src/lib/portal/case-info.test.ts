import { describe, expect, it } from 'vitest';
import { employmentRows, formatWage, infoSections, lastUpdated, priorityDate, recentActivity } from './case-info';
import { eb3Case } from './test-fixtures';
import type { PortalEb3 } from './types';

const BASIS = 'Established by PERM filing date';
const sectionKeys = (over: Partial<PortalEb3>) => infoSections(eb3Case(over), 'en', BASIS).map((s) => s.key);
const rows = (over: Partial<PortalEb3>, key: string) => infoSections(eb3Case(over), 'en', BASIS).find((s) => s.key === key)?.rows ?? [];

describe('priorityDate', () => {
  it('uses the staff date when there is one', () => {
    expect(priorityDate(eb3Case({ priority_date: '2026-03-01', perm_filed_on: '2026-01-01' }))).toEqual({ date: '2026-03-01', basis: 'staff' });
  });
  it('falls back to the PERM filing date, ETA-9089 first, and says so', () => {
    expect(priorityDate(eb3Case({ eta9089_filed_on: '2026-11-02', perm_filed_on: '2026-11-04' }))).toEqual({ date: '2026-11-02', basis: 'perm_filing' });
    expect(priorityDate(eb3Case({ perm_filed_on: '2026-11-04' }))).toEqual({ date: '2026-11-04', basis: 'perm_filing' });
    expect(priorityDate(eb3Case({ priority_date: '2026-11-02', eta9089_filed_on: '2026-11-02' })).basis).toBe('perm_filing');
  });
  it('is empty before PERM is filed', () => {
    expect(priorityDate(eb3Case({ stage: 'contract' }))).toEqual({ date: null, basis: null });
  });
});

describe('infoSections visibility', () => {
  it('shows only the Priority Date section for a new case, as Not Yet Established', () => {
    expect(sectionKeys({ stage: 'screening' })).toEqual(['priority']);
    expect(rows({ stage: 'screening' }, 'priority')).toEqual([{ id: 'priorityDate', value: null, placeholder: 'notYetEstablished' }]);
  });

  it('adds PERM when the case reaches PERM filed, and fills the priority date with its basis', () => {
    expect(sectionKeys({ stage: 'perm_filed', eta9089_filed_on: '2026-11-02' })).toEqual(['perm', 'priority']);
    expect(rows({ stage: 'perm_filed', eta9089_filed_on: '2026-11-02' }, 'priority')).toEqual([
      { id: 'priorityDate', value: 'Nov 2, 2026', placeholder: 'notYetEstablished' },
      { id: 'priorityBasis', value: BASIS, placeholder: 'pending' },
    ]);
    const perm = rows({ stage: 'perm_filed', eta9089_filed_on: '2026-11-02' }, 'perm');
    expect(perm.map((r) => [r.id, r.value, r.placeholder])).toEqual([
      ['permCaseNumber', null, 'notYetAssigned'], ['etaFiled', 'Nov 2, 2026', 'notYetFiled'], ['permStatus', null, 'pending'],
      ['permCertified', null, 'awaitingApproval'], ['permExpires', null, 'pending'],
    ]);
  });

  it('adds USCIS at I-140 filed with labels instead of blanks', () => {
    expect(sectionKeys({ stage: 'i140_filed' })).toEqual(['perm', 'priority', 'uscis']);
    expect(rows({ stage: 'i140_filed' }, 'uscis').map((r) => [r.id, r.placeholder])).toEqual([
      ['i140Receipt', 'notYetFiled'], ['i140Filed', 'notYetFiled'], ['i140Approved', 'awaitingApproval'], ['uscisStatus', 'pending'],
    ]);
  });

  it('adds NVC and consular only when the consular case gets there', () => {
    expect(sectionKeys({ stage: 'waiting_pd' })).toEqual(['perm', 'priority', 'uscis']);
    expect(sectionKeys({ stage: 'nvc' })).toEqual(['perm', 'priority', 'uscis', 'nvc']);
    expect(sectionKeys({ stage: 'interview_scheduled' })).toEqual(['perm', 'priority', 'uscis', 'nvc', 'consular']);
  });

  it('shows a section early when staff already entered data in it', () => {
    expect(sectionKeys({ stage: 'contract', embassy: 'Ho Chi Minh City' })).toEqual(['priority', 'consular']);
  });

  it('hides DQ when it is not applicable and shows the invoice only when it exists', () => {
    const na = { stage: 'nvc' as const, milestones: [{ stage: 'dq' as const, flag: 'not_applicable' as const, completed_on: null, client_note: null, updated_at: 'x' }] };
    expect(rows(na, 'nvc').map((r) => r.id)).toEqual(['nvcCaseNumber', 'nvcCreated', 'ds260Status']);
    expect(rows({ stage: 'nvc', nvc_invoice_id: 'INV-1' }, 'nvc').map((r) => r.id)).toEqual(['nvcCaseNumber', 'nvcCreated', 'nvcInvoice', 'ds260Status', 'dqDate']);
  });

  it('keeps NVC and consular off the adjustment path, and shows the I-485 receipt there', () => {
    expect(sectionKeys({ path: 'us_aos', stage: 'green_card' })).toEqual(['perm', 'priority', 'uscis']);
    expect(rows({ path: 'us_aos', stage: 'i485_filed' }, 'uscis').map((r) => r.id)).toContain('i485Receipt');
    expect(rows({ stage: 'i140_filed' }, 'uscis').map((r) => r.id)).not.toContain('i485Receipt');
  });

  it('formats dates in Vietnamese too', () => {
    const vi = infoSections(eb3Case({ stage: 'perm_filed', eta9089_filed_on: '2026-11-02' }), 'vi', BASIS);
    expect(vi.find((s) => s.key === 'perm')?.rows.find((r) => r.id === 'etaFiled')?.value).toBe('02/11/2026');
  });
});

describe('formatWage and employmentRows', () => {
  const units = { hour: 'hour', year: 'year' };
  const copy = { unit: units, hours: (h: number) => `${h} h/week` };

  it('keeps the unit with the amount and never assumes hourly', () => {
    expect(formatWage(15, 'hour', units)).toBe('$15.00 / hour');
    expect(formatWage(52000, 'year', units)).toBe('$52,000.00 / year');
    expect(formatWage(15, null, units)).toBeNull();
    expect(formatWage(null, 'hour', units)).toBeNull();
  });

  it('lists only what exists, defaulting the location to city and state', () => {
    const e = eb3Case({ job_title: 'Restaurant Cook', employer_name: 'ABC Restaurant LLC', employer_city: 'Charlotte', employer_state: 'North Carolina', wage_amount: 15, wage_unit: 'hour', work_schedule: 'Full-time', hours_per_week: 40, employer_matched_on: '2026-10-01' });
    expect(employmentRows(e, 'en', copy)).toEqual([
      { id: 'jobTitle', value: 'Restaurant Cook' },
      { id: 'employer', value: 'ABC Restaurant LLC' },
      { id: 'workLocation', value: 'Charlotte, North Carolina' },
      { id: 'wage', value: '$15.00 / hour' },
      { id: 'schedule', value: 'Full-time · 40 h/week' },
      { id: 'matched', value: 'Oct 1, 2026' },
    ]);
  });

  it('adds the street address only when there is one, and the description last', () => {
    const e = eb3Case({ employer_address: '12 Main St', employer_city: 'Charlotte', employer_state: 'NC', employer_zip: '28202', work_location: 'Plant 2', job_description: 'Cooks meals.', soc_code: '35-2014' });
    expect(employmentRows(e, 'en', copy)).toEqual([
      { id: 'address', value: '12 Main St, Charlotte, NC, 28202' },
      { id: 'workLocation', value: 'Plant 2' },
      { id: 'soc', value: '35-2014' },
      { id: 'description', value: 'Cooks meals.' },
    ]);
  });

  it('has no rows for a case with no job information yet', () => {
    expect(employmentRows(eb3Case(), 'en', copy)).toEqual([]);
  });
});

describe('recentActivity', () => {
  const text = { stage: (l: string) => `Case status updated to ${l}`, note: 'Update from Manna', milestone: (l: string) => `${l}: note from Manna` };
  const labels = { contract: 'Contract signed', perm_filed: 'PERM filed' } as never;

  it('merges stage changes, notes and milestone notes, newest first, at most the limit', () => {
    const e = eb3Case({
      events: [
        { kind: 'stage_change', from_stage: 'contract', to_stage: 'perm_filed', body: null, created_at: '2026-12-03T00:00:00Z' },
        { kind: 'note', from_stage: null, to_stage: null, body: 'Passport received', created_at: '2026-12-01T00:00:00Z' },
        { kind: 'stage_change', from_stage: null, to_stage: 'contract', body: null, created_at: '2026-10-01T00:00:00Z' },
      ],
      milestones: [{ stage: 'contract', flag: null, completed_on: null, client_note: 'Signed copy attached', updated_at: '2026-12-02T00:00:00Z' }, { stage: 'dq', flag: null, completed_on: null, client_note: null, updated_at: '2026-12-04T00:00:00Z' }],
    });
    expect(recentActivity(e, text, labels).map((a) => [a.title, a.description])).toEqual([
      ['Case status updated to PERM filed', null],
      ['Contract signed: note from Manna', 'Signed copy attached'],
      ['Update from Manna', 'Passport received'],
      ['Case status updated to Contract signed', null],
    ]);
    expect(recentActivity(e, text, labels, 2)).toHaveLength(2);
  });

  it('ignores milestone notes for stages outside the current path after a path switch', () => {
    const nvcNote = [{ stage: 'nvc' as const, flag: null, completed_on: null, client_note: 'Invoice paid', updated_at: '2026-12-02T00:00:00Z' }];
    const nvcLabels = { nvc: 'NVC' } as never;
    expect(recentActivity(eb3Case({ path: 'us_aos', milestones: nvcNote }), text, nvcLabels)).toEqual([]);
    expect(recentActivity(eb3Case({ path: 'vn_consular', milestones: nvcNote }), text, nvcLabels).map((a) => a.description)).toEqual(['Invoice paid']);
  });

  it('is empty when nothing visible happened', () => {
    expect(recentActivity(eb3Case(), text, labels)).toEqual([]);
  });
});

describe('lastUpdated', () => {
  const ms = (stage: PortalEb3['stage'], updated_at: string) => ({ stage, flag: null, completed_on: null, client_note: 'x', updated_at });

  it('takes the newest of the case row, a visible event and a milestone change', () => {
    const eb3 = eb3Case({
      updated_at: '2026-11-01T00:00:00+00:00',
      events: [{ kind: 'note', from_stage: null, to_stage: null, body: 'hi', created_at: '2026-11-10T00:00:00+00:00' }],
      milestones: [ms('screening', '2026-11-20T00:00:00+00:00'), ms('contract', '2026-11-05T00:00:00+00:00')],
    });
    expect(lastUpdated(eb3)).toBe('2026-11-20T00:00:00+00:00');
  });

  it('falls back to the stage change time, then to nothing', () => {
    expect(lastUpdated(eb3Case({ updated_at: null, stage_changed_at: '2026-10-01T00:00:00+00:00', events: [], milestones: [] }))).toBe('2026-10-01T00:00:00+00:00');
    expect(lastUpdated(eb3Case({ updated_at: null, stage_changed_at: null, events: [], milestones: [] }))).toBeNull();
  });
});
