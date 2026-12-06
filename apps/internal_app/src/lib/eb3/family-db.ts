import type { SupabaseClient } from '@supabase/supabase-js'
import type { Result } from '@/lib/jobs/types'

type Db = SupabaseClient
const fail = (error: string): { ok: false; error: string } => ({ ok: false, error })

export interface Eb3Principal {
  id: string
  first_name: string
  middle_name: string | null
  last_name: string
  date_of_birth: string | null
  country_of_birth: string | null
  citizenship_country: string | null
  passport_number: string | null
  passport_expires_on: string | null
}

export interface FamilyChangeRequest {
  id: string
  dependent_id: string | null
  person_label: string
  message: string
  status: 'open' | 'resolved'
  staff_reply: string | null
  created_at: string
  resolved_at: string | null
}

const PRINCIPAL_COLUMNS =
  'id, first_name, middle_name, last_name, date_of_birth, country_of_birth, citizenship_country, passport_number, passport_expires_on'
const REQUEST_COLUMNS = 'id, dependent_id, person_label, message, status, staff_reply, created_at, resolved_at'

export async function loadPrincipal(db: Db, clientId: string): Promise<Eb3Principal | null> {
  const { data, error } = await db.from('clients').select(PRINCIPAL_COLUMNS).eq('id', clientId).maybeSingle()
  if (error) throw error
  return (data as Eb3Principal | null) ?? null
}

export async function listChangeRequests(db: Db, caseId: string): Promise<FamilyChangeRequest[]> {
  const { data, error } = await db
    .from('eb3_family_change_requests')
    .select(REQUEST_COLUMNS)
    .eq('eb3_case_id', caseId)
    .order('created_at', { ascending: false })
  if (error) throw error
  const rows = (data ?? []) as FamilyChangeRequest[]
  const newest = (a: FamilyChangeRequest, b: FamilyChangeRequest) => b.created_at.localeCompare(a.created_at)
  return [...rows.filter((r) => r.status === 'open').sort(newest), ...rows.filter((r) => r.status !== 'open').sort(newest)]
}

export async function setRequestStatus(db: Db, requestId: string, status: 'open' | 'resolved', reply: string | null): Promise<Result<null>> {
  const { data, error } = await db
    .from('eb3_family_change_requests')
    .update({ status, staff_reply: reply })
    .eq('id', requestId)
    .select('id')
  if (error) return fail(error.message)
  if (((data ?? []) as unknown[]).length === 0) return fail('Request not found.')
  return { ok: true, value: null }
}

export async function deleteChangeRequest(db: Db, requestId: string): Promise<Result<null>> {
  const { data, error } = await db.from('eb3_family_change_requests').delete().eq('id', requestId).select('id')
  if (error) return fail(error.message)
  if (((data ?? []) as unknown[]).length === 0) return fail('Only an admin can delete a request.')
  return { ok: true, value: null }
}
