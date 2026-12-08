// What portal_my_services() (migration 026) returns. Keys mirror the internal
// app; labels live in copy.ts and eb3-copy.ts.

export const EB3_SHARED = ['screening', 'contract', 'employer_match', 'perm_pending', 'perm_filed', 'perm_approved', 'i140_filed', 'i140_approved', 'waiting_pd'] as const;
export const EB3_VN = ['nvc', 'ds260_submitted', 'dq', 'interview_scheduled', 'consular_interview', 'visa_issued', 'entered_us'] as const;
export const EB3_US = ['i485_filed', 'biometrics_interview', 'green_card'] as const;
export const EB3_SIDE = ['on_hold', 'cancelled'] as const;
export const EB3_STAGES = [...EB3_SHARED, ...EB3_VN, ...EB3_US, ...EB3_SIDE] as const;
export type Eb3Stage = (typeof EB3_STAGES)[number];
export type Eb3Path = 'vn_consular' | 'us_aos';

export const MILESTONE_FLAGS = ['waiting_government', 'action_required', 'on_hold', 'not_applicable'] as const;
export type MilestoneFlag = (typeof MILESTONE_FLAGS)[number];

/** Phase 3 depends on the path: NVC & consular, or adjustment of status. */
export type PhaseKey = 'employer_perm' | 'uscis' | 'nvc_consular' | 'adjustment';
export type MilestoneStatus = 'completed' | 'current' | 'upcoming' | MilestoneFlag;
export type Placeholder = 'notYetFiled' | 'notYetAssigned' | 'pending' | 'awaitingApproval' | 'notYetEstablished';
export type EmploymentRowId = 'jobTitle' | 'employer' | 'address' | 'workLocation' | 'wage' | 'schedule' | 'soc' | 'matched' | 'description';
export type InfoSectionKey = 'perm' | 'priority' | 'uscis' | 'nvc' | 'consular';
export type InfoRowId =
  | 'permCaseNumber' | 'etaFiled' | 'permStatus' | 'permCertified' | 'permExpires'
  | 'priorityDate' | 'priorityBasis'
  | 'i140Receipt' | 'i140Filed' | 'i140Approved' | 'uscisStatus' | 'i140Notice' | 'i485Receipt'
  | 'nvcCaseNumber' | 'nvcCreated' | 'nvcInvoice' | 'ds260Status' | 'dqDate'
  | 'embassy' | 'interviewDate' | 'interviewStatus' | 'visaIssued';

export const CASE_STATUSES = ['documents_pending', 'ready_to_file', 'submitted', 'receipt_received', 'in_progress', 'rfe_issued', 'approved', 'denied'] as const;
export type CaseStatus = (typeof CASE_STATUSES)[number];

export type JobStatus = 'open' | 'in_progress' | 'complete';
export type StepStatus = 'todo' | 'in_progress' | 'waiting_client' | 'done' | 'skipped';
export type StepOwner = 'manna' | 'client' | 'third_party';
export type JobServiceType = 'immigration' | 'tax' | 'insurance' | 'ai' | 'business';

/** Service pages under /[locale]/services/<key>. */
export const SERVICE_KEYS = ['immigration', 'tax', 'insurance', 'ai', 'business', 'personal-documents'] as const;
export type ServiceKey = (typeof SERVICE_KEYS)[number];

export interface PortalStep {
  id: string; position: number; title_en: string; title_vi: string;
  owner: StepOwner; status: StepStatus; client_note: string | null;
  description_en: string | null; description_vi: string | null; completed_at: string | null;
}
export interface PortalJob {
  id: string; service_type: JobServiceType; template_key: string | null;
  title_en: string | null; title_vi: string | null; status: JobStatus; updated_at: string; steps: PortalStep[];
}
export interface PortalEb3Event {
  kind: 'stage_change' | 'note';
  from_stage: Eb3Stage | null;
  to_stage: Eb3Stage | null;
  body: string | null;
  created_at: string;
}
/** Client-safe milestone overlay. There is deliberately no internal_note here. */
export interface PortalMilestone {
  stage: Eb3Stage;
  flag: MilestoneFlag | null;
  completed_on: string | null;
  client_note: string | null;
  updated_at: string;
}

export const EB3_TEXT_KEYS = [
  'priority_date', 'employer_name', 'job_title', 'stage_changed_at', 'updated_at',
  'employer_state', 'employer_address', 'employer_city', 'employer_zip', 'work_location', 'work_schedule',
  'soc_code', 'job_description', 'employer_matched_on',
  'perm_case_number', 'perm_status', 'eta9089_filed_on', 'perm_filed_on', 'perm_approved_on', 'perm_expires_on',
  'i140_receipt', 'uscis_status', 'i140_filed_on', 'i140_approved_on', 'i140_notice_on', 'i485_receipt',
  'nvc_case_number', 'nvc_created_on', 'nvc_invoice_id', 'ds260_status', 'dq_on',
  'embassy', 'interview_on', 'interview_status', 'visa_issued_on',
] as const;
export const EB3_NUMBER_KEYS = ['hours_per_week', 'wage_amount'] as const;
export type Eb3TextKey = (typeof EB3_TEXT_KEYS)[number];
export type Eb3NumberKey = (typeof EB3_NUMBER_KEYS)[number];

export type PortalEb3 = {
  id: string;
  stage: Eb3Stage;
  path: Eb3Path;
  wage_unit: 'hour' | 'year' | null;
  dependents_count: number;
  milestones: PortalMilestone[];
  events: PortalEb3Event[];
} & Record<Eb3TextKey, string | null> & Record<Eb3NumberKey, number | null>;

export interface PortalForm { form_type: string; receipt_number: string | null; current_uscis_status: string | null; last_checked_at: string | null }
export interface PortalCase { id: string; case_type: string; status: CaseStatus; forms: PortalForm[] }
export interface PortalData {
  clients: { id: string; first_name: string }[];
  jobs: PortalJob[];
  eb3: PortalEb3[];
  cases: PortalCase[];
}

export const EMPTY_PORTAL: PortalData = { clients: [], jobs: [], eb3: [], cases: [] };

const list = <T>(value: unknown): T[] => (Array.isArray(value) ? (value as T[]) : []);
const record = (value: unknown): Record<string, unknown> => (value && typeof value === 'object' ? (value as Record<string, unknown>) : {});
const text = (value: unknown): string | null => (typeof value === 'string' && value !== '' ? value : null);
const number = (value: unknown): number | null => (typeof value === 'number' && Number.isFinite(value) ? value : null);

const STAGE_SET = new Set<string>(EB3_STAGES);
const FLAG_SET = new Set<string>(MILESTONE_FLAGS);
const stage = (value: unknown): Eb3Stage | null => (typeof value === 'string' && STAGE_SET.has(value) ? (value as Eb3Stage) : null);

function normalizeMilestone(raw: unknown): PortalMilestone[] {
  const r = record(raw);
  const s = stage(r.stage);
  if (!s) return [];
  return [{
    stage: s,
    flag: typeof r.flag === 'string' && FLAG_SET.has(r.flag) ? (r.flag as MilestoneFlag) : null,
    completed_on: text(r.completed_on),
    client_note: text(r.client_note),
    updated_at: typeof r.updated_at === 'string' ? r.updated_at : '',
  }];
}

function normalizeEvent(raw: unknown): PortalEb3Event[] {
  const r = record(raw);
  if ((r.kind !== 'stage_change' && r.kind !== 'note') || typeof r.created_at !== 'string' || r.created_at.length < 10) return [];
  return [{ kind: r.kind, from_stage: stage(r.from_stage), to_stage: stage(r.to_stage), body: text(r.body), created_at: r.created_at }];
}

/** One EB-3 case from the RPC: trusted for shapes, never for being present. null when unusable. */
export function normalizeEb3(raw: unknown): PortalEb3 | null {
  const r = record(raw);
  const s = stage(r.stage);
  if (typeof r.id !== 'string' || !s) return null;
  const texts = Object.fromEntries(EB3_TEXT_KEYS.map((key) => [key, text(r[key])])) as Record<Eb3TextKey, string | null>;
  const numbers = Object.fromEntries(EB3_NUMBER_KEYS.map((key) => [key, number(r[key])])) as Record<Eb3NumberKey, number | null>;
  return {
    ...texts,
    ...numbers,
    id: r.id,
    stage: s,
    path: r.path === 'us_aos' ? 'us_aos' : 'vn_consular',
    wage_unit: r.wage_unit === 'hour' || r.wage_unit === 'year' ? r.wage_unit : null,
    dependents_count: number(r.dependents_count) ?? 0,
    milestones: list<unknown>(r.milestones).flatMap(normalizeMilestone),
    events: list<unknown>(r.events).flatMap(normalizeEvent),
  };
}

/** A job from the RPC: step keys added in 031 are null when the payload predates it. */
function normalizeJob(raw: unknown): PortalJob[] {
  const r = record(raw);
  if (typeof r.id !== 'string') return [];
  return [{
    ...(r as unknown as PortalJob),
    steps: list<unknown>(r.steps).map((s) => {
      const x = record(s);
      return {
        ...(x as unknown as PortalStep),
        description_en: text(x.description_en),
        description_vi: text(x.description_vi),
        completed_at: text(x.completed_at),
      };
    }),
  }];
}

/** The function's jsonb, trusted for field shapes, never for being present. */
export function parsePortalData(raw: unknown): PortalData {
  const r = record(raw);
  return {
    clients: list(r.clients),
    jobs: list<unknown>(r.jobs).flatMap(normalizeJob),
    eb3: list<unknown>(r.eb3).flatMap((e) => normalizeEb3(e) ?? []),
    cases: list(r.cases),
  };
}
