import { describe, expect, it } from 'vitest';
import { PORTAL_COPY } from './copy';
import { EB3_PORTAL_COPY } from './eb3-copy';
import { EB3_STAGES } from './types';

/** The shape of a copy tree: functions as 'fn', strings as 'str'. */
function shape(value: unknown): unknown {
  if (typeof value === 'function') return 'fn';
  if (typeof value === 'string') return 'str';
  return Object.fromEntries(Object.entries(value as object).map(([k, v]) => [k, shape(v)]));
}

function strings(value: unknown): string[] {
  if (typeof value === 'string') return [value];
  if (typeof value === 'function') return [];
  return Object.values(value as object).flatMap(strings);
}

describe('EB-3 portal copy', () => {
  it('has the same keys in Vietnamese and English', () => {
    expect(shape(EB3_PORTAL_COPY.vi)).toEqual(shape(EB3_PORTAL_COPY.en));
  });

  it('has no empty text', () => {
    for (const locale of ['vi', 'en'] as const) for (const s of strings(EB3_PORTAL_COPY[locale])) expect(s.trim()).not.toBe('');
  });

  it('describes and labels every stage, including the three new ones', () => {
    for (const locale of ['vi', 'en'] as const) {
      for (const stage of EB3_STAGES) {
        expect(EB3_PORTAL_COPY[locale].stageText[stage]).toBeTruthy();
        expect(PORTAL_COPY[locale].eb3Stage[stage]).toBeTruthy();
      }
    }
  });

  it('is reachable from PORTAL_COPY and keeps the English labels the portal promises', () => {
    expect(PORTAL_COPY.en.eb3Portal).toBe(EB3_PORTAL_COPY.en);
    const en = EB3_PORTAL_COPY.en;
    expect(en.placeholder).toEqual({ notYetFiled: 'Not Yet Filed', notYetAssigned: 'Not Yet Assigned', pending: 'Pending', awaitingApproval: 'Awaiting Approval', notYetEstablished: 'Not Yet Established' });
    expect(en.welcome('John')).toBe('Welcome back, John');
    expect(en.phaseOf(1, 3)).toBe('Phase 1 of 3');
    expect(en.milestonesDone(7, 13)).toBe('7 of 13 milestones completed');
    expect(en.phase.nvc_consular).toBe('NVC & Consular Processing');
  });

  it('never talks about a percentage, a time estimate or a guarantee', () => {
    const forbidden = /%|estimat|expected|approximately|within \d|weeks?|months?|guarantee|ước tính|dự kiến|khoảng|đảm bảo|tuần|tháng/i;
    for (const locale of ['vi', 'en'] as const) {
      const c = EB3_PORTAL_COPY[locale];
      // The weekly unit is a work-schedule fact, not a time estimate, so it is the one thing taken out of the sample.
      const hours = c.employment.hours(40).replace(/\/(week|tuần)$/, '');
      const samples = [
        c.welcome('A'), c.phaseOf(1, 3), c.milestonesDone(1, 2), c.lastUpdated('x'), c.completedOn('x'),
        hours, c.activity.stage('x'), c.activity.milestone('x'),
      ];
      for (const s of [...strings(c), ...samples]) expect(s, `${locale}: ${s}`).not.toMatch(forbidden);
    }
  });

  it('uses the stage label as the cancelled badge', () => {
    for (const locale of ['vi', 'en'] as const) expect(EB3_PORTAL_COPY[locale].badge.cancelled).toBe(PORTAL_COPY[locale].eb3Stage.cancelled);
  });

  it('does not promise an interview or a fit', () => {
    expect(EB3_PORTAL_COPY.en.stageText.biometrics_interview).toBe('Biometrics appointment, and an interview if USCIS requires one.');
    expect(EB3_PORTAL_COPY.vi.stageText.biometrics_interview).toBe('Lịch lấy sinh trắc học, và phỏng vấn nếu USCIS yêu cầu.');
    expect(EB3_PORTAL_COPY.en.stageText.screening).toMatch(/check whether the EB-3 path fits/);
    expect(EB3_PORTAL_COPY.vi.stageText.screening).toMatch(/xem diện EB-3 có phù hợp không/);
  });

  it('uses Vietnamese wording for phases and the matched-employer row', () => {
    expect(EB3_PORTAL_COPY.vi.phaseOf(1, 3)).toBe('Chặng 1/3');
    expect(EB3_PORTAL_COPY.vi.employment.rows.matched).toBe('Đã có chủ lao động');
    expect(EB3_PORTAL_COPY.en.employment.rows.matched).toBe('Employer Matched');
  });

  it('has a loading label', () => {
    expect(EB3_PORTAL_COPY.en.loading).toBe('Loading');
    expect(EB3_PORTAL_COPY.vi.loading).toBe('Đang tải');
  });
});
