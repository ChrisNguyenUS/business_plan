import type { PortalLocale } from './copy';
import { milestoneStages, stageIndex } from './milestones';
import { formatDay } from './model';
import type { EmploymentRowId, Eb3Stage, InfoRowId, InfoSectionKey, Placeholder, PortalEb3 } from './types';

/** Priority Date: the staff date, else the PERM filing date (never wait for approval), else none. */
export function priorityDate(eb3: PortalEb3): { date: string | null; basis: 'perm_filing' | 'staff' | null } {
  const filing = eb3.eta9089_filed_on ?? eb3.perm_filed_on;
  const date = eb3.priority_date ?? filing;
  if (!date) return { date: null, basis: null };
  return { date, basis: date === filing ? 'perm_filing' : 'staff' };
}

export interface InfoRow { id: InfoRowId; value: string | null; placeholder: Placeholder }
export interface InfoSection { key: InfoSectionKey; rows: InfoRow[] }

function reached(eb3: PortalEb3, stage: Eb3Stage): boolean {
  const i = milestoneStages(eb3.path).indexOf(stage);
  return i >= 0 && stageIndex(eb3) >= i;
}

const hasData = (eb3: PortalEb3, keys: (keyof PortalEb3)[]): boolean =>
  keys.some((key) => eb3[key] !== null && eb3[key] !== undefined && eb3[key] !== '');

const row = (id: InfoRowId, value: string | null, placeholder: Placeholder): InfoRow => ({ id, value, placeholder });

/** Sections by agency; a section appears once the case reaches its stage or staff entered data in it. */
export function infoSections(eb3: PortalEb3, locale: PortalLocale, basisText: string): InfoSection[] {
  const day = (v: string | null) => formatDay(v, locale);
  const out: InfoSection[] = [];

  if (reached(eb3, 'perm_filed') || hasData(eb3, ['perm_case_number', 'eta9089_filed_on', 'perm_filed_on', 'perm_status', 'perm_approved_on', 'perm_expires_on'])) {
    out.push({ key: 'perm', rows: [
      row('permCaseNumber', eb3.perm_case_number, 'notYetAssigned'),
      row('etaFiled', day(eb3.eta9089_filed_on ?? eb3.perm_filed_on), 'notYetFiled'),
      row('permStatus', eb3.perm_status, 'pending'),
      row('permCertified', day(eb3.perm_approved_on), 'awaitingApproval'),
      row('permExpires', day(eb3.perm_expires_on), 'pending'),
    ] });
  }

  const pd = priorityDate(eb3);
  out.push({ key: 'priority', rows: [
    row('priorityDate', day(pd.date), 'notYetEstablished'),
    ...(pd.date && pd.basis === 'perm_filing' ? [row('priorityBasis', basisText, 'pending')] : []),
  ] });

  const showI485 = eb3.path === 'us_aos' && (reached(eb3, 'i485_filed') || eb3.i485_receipt !== null);
  if (reached(eb3, 'i140_filed') || showI485 || hasData(eb3, ['i140_receipt', 'i140_filed_on', 'i140_approved_on', 'uscis_status', 'i140_notice_on'])) {
    out.push({ key: 'uscis', rows: [
      row('i140Receipt', eb3.i140_receipt, 'notYetFiled'),
      row('i140Filed', day(eb3.i140_filed_on), 'notYetFiled'),
      row('i140Approved', day(eb3.i140_approved_on), 'awaitingApproval'),
      row('uscisStatus', eb3.uscis_status, 'pending'),
      ...(eb3.i140_notice_on ? [row('i140Notice', day(eb3.i140_notice_on), 'pending')] : []),
      ...(showI485 ? [row('i485Receipt', eb3.i485_receipt, 'notYetFiled')] : []),
    ] });
  }

  if (reached(eb3, 'nvc') || hasData(eb3, ['nvc_case_number', 'nvc_created_on', 'nvc_invoice_id', 'ds260_status', 'dq_on'])) {
    const dqNotApplicable = eb3.milestones.some((m) => m.stage === 'dq' && m.flag === 'not_applicable');
    out.push({ key: 'nvc', rows: [
      row('nvcCaseNumber', eb3.nvc_case_number, 'notYetAssigned'),
      row('nvcCreated', day(eb3.nvc_created_on), 'pending'),
      ...(eb3.nvc_invoice_id ? [row('nvcInvoice', eb3.nvc_invoice_id, 'pending')] : []),
      row('ds260Status', eb3.ds260_status, 'pending'),
      ...(dqNotApplicable ? [] : [row('dqDate', day(eb3.dq_on), 'pending')]),
    ] });
  }

  if (reached(eb3, 'interview_scheduled') || hasData(eb3, ['embassy', 'interview_on', 'interview_status', 'visa_issued_on'])) {
    out.push({ key: 'consular', rows: [
      row('embassy', eb3.embassy, 'pending'),
      row('interviewDate', day(eb3.interview_on), 'pending'),
      row('interviewStatus', eb3.interview_status, 'pending'),
      row('visaIssued', day(eb3.visa_issued_on), 'pending'),
    ] });
  }
  return out;
}

export function formatWage(amount: number | null, unit: 'hour' | 'year' | null, units: { hour: string; year: string }): string | null {
  if (amount === null || unit === null) return null;
  const money = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' }).format(amount);
  return `${money} / ${units[unit]}`;
}

export interface EmploymentRow { id: EmploymentRowId; value: string }

/** Only the facts that exist, in reading order; empty when employer and job are not known yet. */
export function employmentRows(
  eb3: PortalEb3,
  locale: PortalLocale,
  copy: { unit: { hour: string; year: string }; hours: (hours: number) => string },
): EmploymentRow[] {
  const join = (parts: (string | null)[], sep: string) => parts.filter(Boolean).join(sep) || null;
  const address = eb3.employer_address ? join([eb3.employer_address, eb3.employer_city, eb3.employer_state, eb3.employer_zip], ', ') : null;
  const location = eb3.work_location ?? join([eb3.employer_city, eb3.employer_state], ', ');
  const schedule = join([eb3.work_schedule, eb3.hours_per_week !== null ? copy.hours(eb3.hours_per_week) : null], ' · ');
  const candidates: [EmploymentRowId, string | null][] = [
    ['jobTitle', eb3.job_title],
    ['employer', eb3.employer_name],
    ['address', address],
    ['workLocation', location],
    ['wage', formatWage(eb3.wage_amount, eb3.wage_unit, copy.unit)],
    ['schedule', schedule],
    ['soc', eb3.soc_code],
    ['matched', formatDay(eb3.employer_matched_on, locale)],
    ['description', eb3.job_description],
  ];
  return candidates.flatMap(([id, value]) => (value ? [{ id, value }] : []));
}

export interface ActivityItem { key: string; at: string; title: string; description: string | null }
interface ActivityCopy { stage: (label: string) => string; note: string; milestone: (label: string) => string }

/** Client-visible history plus milestone notes for the client, newest first. */
export function recentActivity(eb3: PortalEb3, copy: ActivityCopy, stageLabels: Record<Eb3Stage, string>, limit = 5): ActivityItem[] {
  const items: ActivityItem[] = [];
  eb3.events.forEach((e, i) => {
    if (e.kind === 'stage_change' && e.to_stage) items.push({ key: `e-${i}`, at: e.created_at, title: copy.stage(stageLabels[e.to_stage]), description: null });
    else if (e.kind === 'note' && e.body) items.push({ key: `e-${i}`, at: e.created_at, title: copy.note, description: e.body });
  });
  // Overlays are validated against the path only when staff save them, so a path switch can leave stale ones behind.
  const stages = milestoneStages(eb3.path);
  for (const m of eb3.milestones) {
    if (m.client_note && stages.includes(m.stage)) items.push({ key: `m-${m.stage}`, at: m.updated_at, title: copy.milestone(stageLabels[m.stage]), description: m.client_note });
  }
  return items.sort((a, b) => b.at.localeCompare(a.at)).slice(0, limit);
}

/** Newest client-visible change: the case row, a visible event or a milestone (dated by its client-visible change). */
export function lastUpdated(eb3: PortalEb3): string | null {
  const times = [eb3.updated_at ?? eb3.stage_changed_at, ...eb3.events.map((e) => e.created_at), ...eb3.milestones.map((m) => m.updated_at)]
    .filter((t): t is string => !!t);
  return times.length ? times.reduce((a, b) => (b.localeCompare(a) > 0 ? b : a)) : null;
}
