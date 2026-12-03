export type Eb3FieldName =
  | 'priority_date' | 'perm_filed_on' | 'perm_approved_on' | 'i140_receipt' | 'i140_filed_on'
  | 'i140_approved_on' | 'i485_receipt' | 'nvc_case_number'
  | 'employer_name' | 'employer_state' | 'job_title' | 'wage_amount' | 'wage_unit'

export interface FieldDef {
  name: Eb3FieldName
  label: string
  kind: 'date' | 'text' | 'money' | 'wage_unit'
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
  { name: 'employer_state', label: 'State', kind: 'text' },
  { name: 'job_title', label: 'Position', kind: 'text' },
  { name: 'wage_amount', label: 'Wage', kind: 'money' },
  { name: 'wage_unit', label: 'Wage unit', kind: 'wage_unit' },
]
