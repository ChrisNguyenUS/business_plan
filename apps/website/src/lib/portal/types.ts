// What portal_my_services() (migration 025) returns. Keys mirror the internal
// app; labels live in copy.ts.

export const EB3_SHARED = ['screening', 'contract', 'employer_match', 'perm_filed', 'perm_approved', 'i140_filed', 'i140_approved', 'waiting_pd'] as const;
export const EB3_VN = ['nvc', 'consular_interview', 'visa_issued', 'entered_us'] as const;
export const EB3_US = ['i485_filed', 'biometrics_interview', 'green_card'] as const;
export const EB3_SIDE = ['on_hold', 'cancelled'] as const;
export const EB3_STAGES = [...EB3_SHARED, ...EB3_VN, ...EB3_US, ...EB3_SIDE] as const;
export type Eb3Stage = (typeof EB3_STAGES)[number];
export type Eb3Path = 'vn_consular' | 'us_aos';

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
}
export interface PortalJob {
  id: string; service_type: JobServiceType; template_key: string | null;
  title_en: string | null; title_vi: string | null; status: JobStatus; updated_at: string; steps: PortalStep[];
}
export interface PortalEb3Event { kind: 'stage_change' | 'note'; to_stage: Eb3Stage | null; body: string | null; created_at: string }
export interface PortalEb3 {
  id: string; stage: Eb3Stage; path: Eb3Path; priority_date: string | null;
  employer_name: string | null; job_title: string | null; events: PortalEb3Event[];
}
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

/** The function's jsonb, trusted for field shapes, never for being present. */
export function parsePortalData(raw: unknown): PortalData {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  return { clients: list(r.clients), jobs: list(r.jobs), eb3: list(r.eb3), cases: list(r.cases) };
}
