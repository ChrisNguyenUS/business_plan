import type { ClientBrief } from '@/lib/jobs/types'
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
  kind: 'stage_change' | 'note'
  from_stage: Eb3Stage | null
  to_stage: Eb3Stage | null
  body: string | null
  client_visible: boolean
  created_at: string
  author_name: string | null
}

export interface Eb3Dependent {
  id: string
  full_name: string
  relation: 'spouse' | 'child'
  date_of_birth: string | null
  client_id: string | null
}

export interface Eb3Payment {
  id: string
  amount: number
  payment_date: string
  method: PaymentMethod
  milestone_label: string | null
}

export interface Eb3Detail extends Eb3CaseRow {
  client: ClientBrief | null
  events: Eb3Event[]
  dependents: Eb3Dependent[]
  payments: Eb3Payment[]
}

export interface Eb3CaseBrief {
  id: string
  stage: Eb3Stage
}
