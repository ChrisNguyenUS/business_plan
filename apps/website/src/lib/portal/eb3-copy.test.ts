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

  it('never talks about a percentage or an estimated time', () => {
    for (const locale of ['vi', 'en'] as const) {
      const all = strings(EB3_PORTAL_COPY[locale]).join(' ').toLowerCase();
      expect(all).not.toMatch(/%|estimated|ước tính|dự kiến/);
    }
  });
});
