import type { SupabaseClient } from '@supabase/supabase-js'
import { caseTypeLabel, personName } from './format'
import { HIT_LIMIT, type Hit } from './types'
import { clientSearchFilter } from './term'

type Db = Pick<SupabaseClient, 'from'>
const LEAD_CANDIDATES = 20

type Person = { first_name: string | null; last_name: string | null }

// Every query runs as the signed-in user, so RLS decides what comes back.
// `term` is already cleaned (cleanSearchTerm): safe inside an or() filter.

function rows<T>(result: { data: unknown; error: unknown }): T[] {
  if (result.error) throw result.error
  return (result.data as T[] | null) ?? []
}

export async function searchClients(db: Db, term: string): Promise<Hit[]> {
  const data = rows<Person & { id: string; a_number: string | null }>(
    await db
      .from('clients')
      .select('id, first_name, last_name, a_number')
      .or(clientSearchFilter(term))
      .order('last_name')
      .limit(HIT_LIMIT)
  )
  return data.map((c) => ({ kind: 'client', id: c.id, label: personName(c), sub: c.a_number ? `A# ${c.a_number}` : null }))
}

/** Clients whose name matches: the cases and EB-3 cases are found through them. */
export async function clientIdsByName(db: Db, term: string): Promise<string[]> {
  const like = `%${term}%`
  const data = rows<{ id: string }>(
    await db.from('clients').select('id').or(`last_name.ilike.${like},first_name.ilike.${like}`).limit(50)
  )
  return data.map((c) => c.id)
}

export async function searchCases(db: Db, term: string, clientIds: string[]): Promise<Hit[]> {
  const forms = rows<{ case_id: string }>(
    await db.from('case_forms').select('case_id').ilike('receipt_number', `%${term}%`).limit(HIT_LIMIT)
  )
  const caseIds = [...new Set(forms.map((f) => f.case_id))]
  const filters = [
    caseIds.length > 0 ? `id.in.(${caseIds.join(',')})` : null,
    clientIds.length > 0 ? `primary_client_id.in.(${clientIds.join(',')})` : null,
  ].filter((f): f is string => f !== null)
  if (filters.length === 0) return []
  const data = rows<{ id: string; case_type: string | null; primary_client: Person | null }>(
    await db
      .from('cases')
      .select('id, case_type, primary_client:clients!cases_primary_client_id_fkey(first_name, last_name)')
      .or(filters.join(','))
      .order('created_at', { ascending: false })
      .limit(HIT_LIMIT)
  )
  return data.map((c) => ({ kind: 'case', id: c.id, label: personName(c.primary_client), sub: caseTypeLabel(c.case_type) }))
}

export async function searchEb3(db: Db, term: string, clientIds: string[]): Promise<Hit[]> {
  const filters = [`employer_name.ilike.%${term}%`, clientIds.length > 0 ? `client_id.in.(${clientIds.join(',')})` : null].filter(
    (f): f is string => f !== null
  )
  const data = rows<{ id: string; employer_name: string | null; client: Person | null }>(
    await db
      .from('eb3_cases')
      .select('id, employer_name, client:clients!eb3_cases_client_id_fkey(first_name, last_name)')
      .or(filters.join(','))
      .order('updated_at', { ascending: false })
      .limit(HIT_LIMIT)
  )
  return data.map((e) => ({ kind: 'eb3', id: e.id, label: personName(e.client), sub: e.employer_name }))
}

/**
 * Leads an admin hid stay out of search, as they stay out of the Leads page.
 * Reads a few extra matches and checks only those against hidden_leads, so
 * both queries stay small however many leads are hidden.
 */
export async function searchLeads(db: Db, term: string): Promise<Hit[]> {
  const like = `%${term}%`
  const found = rows<{ user_id: string; full_name: string | null; email: string | null }>(
    await db
      .from('n400_leads_view')
      .select('user_id, full_name, email')
      .eq('role', 'client')
      .or(`full_name.ilike.${like},email.ilike.${like}`)
      .limit(LEAD_CANDIDATES)
  )
  if (found.length === 0) return []
  const hidden = new Set(
    rows<{ user_id: string }>(
      await db
        .from('hidden_leads')
        .select('user_id')
        .in('user_id', found.map((l) => l.user_id))
        .limit(LEAD_CANDIDATES)
    ).map((h) => h.user_id)
  )
  return found
    .filter((l) => !hidden.has(l.user_id))
    .slice(0, HIT_LIMIT)
    .map((l) => ({ kind: 'lead', id: l.user_id, label: l.full_name || l.email || 'Unnamed', sub: l.email }))
}
