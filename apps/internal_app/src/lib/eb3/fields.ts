export type Eb3FieldName =
  | 'priority_date' | 'perm_filed_on' | 'perm_approved_on' | 'i140_receipt' | 'i140_filed_on'
  | 'i140_approved_on' | 'i485_receipt' | 'nvc_case_number'
  | 'employer_name' | 'employer_state' | 'job_title' | 'wage_amount' | 'wage_unit'
  | 'employer_address' | 'employer_city' | 'employer_zip' | 'work_location' | 'work_schedule'
  | 'hours_per_week' | 'soc_code' | 'job_description' | 'employer_matched_on'
  | 'perm_case_number' | 'eta9089_filed_on' | 'perm_expires_on' | 'perm_status'
  | 'uscis_status' | 'i140_notice_on'
  | 'nvc_created_on' | 'nvc_invoice_id' | 'ds260_status' | 'dq_on'
  | 'embassy' | 'interview_on' | 'interview_status' | 'visa_issued_on'

export interface FieldDef {
  name: Eb3FieldName
  label: string
  kind: 'date' | 'text' | 'money' | 'wage_unit' | 'number' | 'textarea'
}

/** Names match the form fields parseFieldGroup('dates') reads. */
export const DATES_FIELDS: FieldDef[] = [
  { name: 'priority_date', label: 'Priority date', kind: 'date' },
  { name: 'perm_filed_on', label: 'PERM filed', kind: 'date' },
  { name: 'perm_approved_on', label: 'PERM approved', kind: 'date' },
  { name: 'i140_receipt', label: 'I-140 receipt', kind: 'text' },
  { name: 'i140_filed_on', label: 'I-140 filed', kind: 'date' },
  { name: 'i140_approved_on', label: 'I-140 approved', kind: 'date' },
  { name: 'i485_receipt', label: 'I-485 receipt', kind: 'text' },
  { name: 'nvc_case_number', label: 'NVC case number', kind: 'text' },
]

/** Names match the form fields parseFieldGroup('employer') reads. */
export const EMPLOYER_FIELDS: FieldDef[] = [
  { name: 'employer_name', label: 'Company', kind: 'text' },
  { name: 'job_title', label: 'Position', kind: 'text' },
  { name: 'wage_amount', label: 'Wage', kind: 'money' },
  { name: 'wage_unit', label: 'Wage unit', kind: 'wage_unit' },
]

export const JOB_FIELDS: FieldDef[] = [
  { name: 'employer_address', label: 'Employer address', kind: 'text' },
  { name: 'employer_city', label: 'City', kind: 'text' },
  { name: 'employer_state', label: 'State', kind: 'text' },
  { name: 'employer_zip', label: 'ZIP', kind: 'text' },
  { name: 'work_location', label: 'Work location (if different)', kind: 'text' },
  { name: 'work_schedule', label: 'Work schedule', kind: 'text' },
  { name: 'hours_per_week', label: 'Hours per week', kind: 'number' },
  { name: 'soc_code', label: 'SOC code', kind: 'text' },
  { name: 'employer_matched_on', label: 'Employer matched', kind: 'date' },
  { name: 'job_description', label: 'Job description', kind: 'textarea' },
]

export const PERM_FIELDS: FieldDef[] = [
  { name: 'perm_case_number', label: 'PERM case number', kind: 'text' },
  { name: 'eta9089_filed_on', label: 'ETA-9089 filed', kind: 'date' },
  { name: 'perm_expires_on', label: 'PERM expires', kind: 'date' },
  { name: 'perm_status', label: 'PERM status', kind: 'text' },
]

export const USCIS_FIELDS: FieldDef[] = [
  { name: 'uscis_status', label: 'USCIS status', kind: 'text' },
  { name: 'i140_notice_on', label: 'Notice date', kind: 'date' },
]

export const NVC_FIELDS: FieldDef[] = [
  { name: 'nvc_created_on', label: 'NVC case created', kind: 'date' },
  { name: 'nvc_invoice_id', label: 'Invoice ID', kind: 'text' },
  { name: 'ds260_status', label: 'DS-260 status', kind: 'text' },
  { name: 'dq_on', label: 'Documentarily qualified', kind: 'date' },
]

export const CONSULAR_FIELDS: FieldDef[] = [
  { name: 'embassy', label: 'Embassy / consulate', kind: 'text' },
  { name: 'interview_on', label: 'Interview date', kind: 'date' },
  { name: 'interview_status', label: 'Interview status', kind: 'text' },
  { name: 'visa_issued_on', label: 'Visa issued', kind: 'date' },
]
