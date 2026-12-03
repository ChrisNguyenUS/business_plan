import type { ChipTone } from '@/lib/ui/chip-tones'

export type UserRole = 'staff' | 'admin'

export interface Profile {
  id: string
  created_at: string
  updated_at: string
  name: string | null
  role: UserRole
}

export type ServiceTag = 'immigration' | 'tax' | 'insurance' | 'ai'

export type FormType =
  | 'n400'
  | 'i485'
  | 'i130'
  | 'i765'
  | 'i131'
  | 'i864'
  | 'i693'
  | 'i140'
  | 'i129'
  | 'i589'

// Must match the cases_status_check constraint (migration 001); the website
// portal reads the same values. __tests__/lib/case-status.test.ts pins this.
export const CASE_STATUSES = [
  'documents_pending',
  'ready_to_file',
  'submitted',
  'receipt_received',
  'in_progress',
  'rfe_issued',
  'approved',
  'denied',
] as const

export type CaseStatus = (typeof CASE_STATUSES)[number]

// Chip colour per status (Twenty-style tag palette, see src/lib/ui/chip-tones.ts).
export const CASE_STATUS_COLORS: Record<CaseStatus, ChipTone> = {
  documents_pending: 'amber',
  ready_to_file: 'teal',
  submitted: 'blue',
  receipt_received: 'sky',
  in_progress: 'gray',
  rfe_issued: 'red',
  approved: 'green',
  denied: 'red',
}

// Final outcomes get a filled chip so they stand out in a long list.
export const CASE_STATUS_SOLID: ReadonlySet<CaseStatus> = new Set<CaseStatus>(['approved', 'denied'])

// Sentence-case names for chips and filters (CASE_STATUS_LABELS stays upper
// case for the places that already print it that way).
export const CASE_STATUS_TITLES: Record<CaseStatus, string> = {
  documents_pending: 'Documents pending',
  ready_to_file: 'Ready to file',
  submitted: 'Submitted',
  receipt_received: 'Receipt received',
  in_progress: 'In progress',
  rfe_issued: 'RFE issued',
  approved: 'Approved',
  denied: 'Denied',
}

export const CASE_STATUS_LABELS: Record<CaseStatus, string> = {
  documents_pending: 'DOCUMENTS PENDING',
  ready_to_file: 'READY TO FILE',
  submitted: 'SUBMITTED',
  receipt_received: 'RECEIPT RECEIVED',
  in_progress: 'IN PROGRESS',
  rfe_issued: 'RFE ISSUED',
  approved: 'APPROVED',
  denied: 'DENIED',
}
