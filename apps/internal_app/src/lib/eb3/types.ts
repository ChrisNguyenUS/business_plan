import type { ClientBrief } from '@/lib/jobs/types'
import type { ApplicantStatus } from './family'
import type { Eb3Milestone } from './milestones'
import type { Eb3Category, Eb3Path, Eb3Stage } from './stages'
import type { PaymentMethod } from './validation'

export interface Eb3CaseRow {
  id: string
  client_id: string
  stage: Eb3Stage
  path: Eb3Path
  visa_category: Eb3Category
  priority_date: string | null
  perm_filed_on: string | null
  perm_approved_on: string | null
  i140_receipt: string | null
  i140_filed_on: string | null
  i140_approved_on: string | null
  i485_receipt: string | null
  nvc_case_number: string | null
  employer_name: string | null
  employer_state: string | null
  job_title: string | null
  wage_amount: number | null
  wage_unit: 'hour' | 'year' | null
  fee_total: number | null
  stage_changed_at: string
  created_at: string
  updated_at: string
}

export interface Eb3ListRow extends Eb3CaseRow {
  client: ClientBrief | null
  paid: number
}

export interface Eb3Event {
  id: string
  kind: 'stage_change' | 'note' | 'milestone_update' | 'document_update' | 'family_update'
  from_stage: Eb3Stage | null
  to_stage: Eb3Stage | null
  milestone_stage?: Eb3Stage | null
  body: string | null
  client_visible: boolean
  created_at: string
  author_name: string | null
}

export interface Eb3Dependent {
  id: string
  full_name: string
  first_name: string
  middle_name: string | null
  last_name: string
  relation: 'spouse' | 'child'
  date_of_birth: string | null
  client_id: string | null
  country_of_birth: string | null
  citizenship_country: string | null
  passport_number: string | null
  passport_expires_on: string | null
  applicant_status: ApplicantStatus
  client_note: string | null
  internal_note: string | null
  client_updated_at: string
}

export interface Eb3Payment {
  id: string
  amount: number
  payment_date: string
  method: PaymentMethod
  milestone_label: string | null
}

export interface Eb3PortalFields {
  employer_address: string | null
  employer_city: string | null
  employer_zip: string | null
  work_location: string | null
  work_schedule: string | null
  hours_per_week: number | null
  soc_code: string | null
  job_description: string | null
  employer_matched_on: string | null
  perm_case_number: string | null
  eta9089_filed_on: string | null
  perm_expires_on: string | null
  perm_status: string | null
  uscis_status: string | null
  i140_notice_on: string | null
  nvc_created_on: string | null
  nvc_invoice_id: string | null
  ds260_status: string | null
  dq_on: string | null
  embassy: string | null
  interview_on: string | null
  interview_status: string | null
  visa_issued_on: string | null
}

/** For fixtures and defaults: every portal field blank. */
export const EMPTY_PORTAL_FIELDS: Eb3PortalFields = {
  employer_address: null, employer_city: null, employer_zip: null, work_location: null, work_schedule: null,
  hours_per_week: null, soc_code: null, job_description: null, employer_matched_on: null,
  perm_case_number: null, eta9089_filed_on: null, perm_expires_on: null, perm_status: null,
  uscis_status: null, i140_notice_on: null,
  nvc_created_on: null, nvc_invoice_id: null, ds260_status: null, dq_on: null,
  embassy: null, interview_on: null, interview_status: null, visa_issued_on: null,
}

export interface Eb3Detail extends Eb3CaseRow, Eb3PortalFields {
  client: ClientBrief | null
  events: Eb3Event[]
  dependents: Eb3Dependent[]
  payments: Eb3Payment[]
  milestones: Eb3Milestone[]
}

export interface Eb3CaseBrief {
  id: string
  stage: Eb3Stage
}
