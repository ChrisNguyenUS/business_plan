// Estimator for the "when will my case be decided" box (spec §5.1). Always a month range.
import { addDaysIso, addMonthsYm, isYm, lastDayIso, monthsBetween, ymOf } from './format';
import { PWD_QUEUES, type DolSnapshot, type PwdQueue, type Ym } from './types';

export type WageSource = 'oews' | 'non_oews';
export type EstimateInput =
  | { step: 'perm'; filed: Ym }
  | { step: 'pwd'; filed: Ym; queue: PwdQueue; source: WageSource };
export type Estimate =
  | { kind: 'too_old' }
  | { kind: 'not_published' }
  | { kind: 'in_process'; processing: Ym }
  | { kind: 'past_average'; from: Ym; to: Ym }
  | { kind: 'in_window'; from: Ym; to: Ym }
  | { kind: 'expected'; from: Ym; to: Ym; future: boolean };

/** PERM cases filed before this month live in the old PLC system (plc.doleta.gov). */
export const PERM_OLD_SYSTEM_BEFORE: Ym = '2023-06';

export function permRangeDays(s: DolSnapshot): { min: number; max: number } {
  const v = [s.permDays.d30, s.permDays.d90, s.permDays.d180];
  return { min: Math.min(...v), max: Math.max(...v) };
}

export function estimate(input: EstimateInput, s: DolSnapshot, today: string): Estimate {
  const future = input.filed > ymOf(today);
  if (input.step === 'perm') {
    if (input.filed < PERM_OLD_SYSTEM_BEFORE) return { kind: 'too_old' };
    const { min, max } = permRangeDays(s);
    const earliest = addDaysIso(`${input.filed}-01`, min);
    const latest = addDaysIso(lastDayIso(input.filed), max);
    const from = ymOf(earliest);
    const to = ymOf(latest);
    if (latest < s.permAsOf) return { kind: 'past_average', from, to };
    if (earliest <= s.permAsOf) return { kind: 'in_window', from, to };
    return { kind: 'expected', from, to, future };
  }
  const row = s.pwdQueues.find((q) => q.queue === input.queue);
  const processing = row ? (input.source === 'oews' ? row.oews : row.nonOews) : null;
  if (!processing) return { kind: 'not_published' };
  if (input.filed <= processing) return { kind: 'in_process', processing };
  const lag = Math.max(0, monthsBetween(processing, ymOf(s.pwdAsOf)));
  return { kind: 'expected', from: addMonthsYm(input.filed, lag), to: addMonthsYm(input.filed, lag + 1), future };
}

export function toEstimateParams(input: EstimateInput): URLSearchParams {
  const p = new URLSearchParams({ step: input.step, filed: input.filed });
  if (input.step === 'pwd') { p.set('queue', input.queue); p.set('source', input.source); }
  return p;
}

export function parseEstimateParams(p: URLSearchParams): EstimateInput | null {
  const step = p.get('step');
  const filed = p.get('filed') ?? '';
  if (!isYm(filed)) return null;
  if (step === 'perm') return { step, filed };
  if (step !== 'pwd') return null;
  const queue = (p.get('queue') ?? 'PERM') as PwdQueue;
  const source = (p.get('source') ?? 'oews') as WageSource;
  if (!PWD_QUEUES.includes(queue) || (source !== 'oews' && source !== 'non_oews')) return null;
  return { step, filed, queue, source };
}

/** Month typed by hand where the browser has no month picker: "2026-03", "03/2026", "3-2026". */
export function parseFiledInput(raw: string): Ym | null {
  const s = raw.trim();
  if (isYm(s)) return s;
  const m = /^(\d{1,2})[/-](\d{4})$/.exec(s);
  if (!m) return null;
  const ym = `${m[2]}-${m[1].padStart(2, '0')}`;
  return isYm(ym) ? ym : null;
}

/** Page URL for analytics without ?step=&filed= (the filing month never goes to GA4). */
export function cleanPageLocation(href: string): string {
  const u = new URL(href);
  return `${u.origin}${u.pathname}`;
}
