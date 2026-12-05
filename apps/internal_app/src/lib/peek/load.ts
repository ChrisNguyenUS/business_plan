import { createClient } from '@/lib/supabase/server'
import { getClient } from '@/actions/clients'
import { getCase } from '@/actions/cases'
import { getEb3Case, getEb3CasesForClient } from '@/actions/eb3'
import { getLead, getLeadHiddenAt } from '@/actions/leads'
import { getIsFavorite } from '@/actions/views'
import { listTasksFor } from '@/lib/tasks/tasks-db'
import { listNotes } from '@/lib/notes/notes-db'
import { todayInTexas } from '@/lib/tasks/dates'
import { caseTypeLabel, personName } from '@/lib/search/format'
import type { Peek } from './param'
import type { CasePeekData, ClientPeekData, Eb3PeekData, LeadPeekData, PeekData } from './types'

// The panel reads through the same functions as the detail pages, so RLS and
// their checks apply unchanged. Missing, hidden or failing → null ("isn't
// available"); a failing task/note list alone shows empty, as on the pages.

type Db = Awaited<ReturnType<typeof createClient>>

function soft<T>(label: string, promise: Promise<T>, fallback: T): Promise<T> {
  return promise.catch((error: unknown) => {
    console.error(`[peek] ${label} failed`, error)
    return fallback
  })
}

function addressOf(raw: unknown): string | null {
  if (!raw || typeof raw !== 'object') return null
  const a = raw as Record<string, string | undefined>
  const text = [a.street, a.city, a.state, a.zip].filter(Boolean).join(', ')
  return text || null
}

async function loadClient(db: Db, id: string, isAdmin: boolean): Promise<ClientPeekData | null> {
  const client = await getClient(id).catch(() => null)
  if (!client) return null
  const [cases, eb3, tasks, notes, starred] = await Promise.all([
    db
      .from('cases')
      .select('id, status, case_type')
      .or(`primary_client_id.eq.${id},secondary_client_id.eq.${id}`)
      .order('created_at', { ascending: false })
      .then(({ data, error }) => {
        if (error) throw error
        return (data ?? []) as { id: string; status: string; case_type: string | null }[]
      }),
    getEb3CasesForClient(id),
    soft('tasks', listTasksFor(db, { kind: 'client', id }), []),
    soft('notes', listNotes(db, { kind: 'client', id }), []),
    getIsFavorite('client', id),
  ])
  return {
    kind: 'client',
    id,
    name: personName(client),
    phone: client.phone ?? null,
    email: client.email ?? null,
    aNumber: client.a_number ?? null,
    dateOfBirth: client.date_of_birth ?? null,
    address: addressOf(client.address),
    cases: cases.map((c) => ({ id: c.id, status: c.status, caseType: caseTypeLabel(c.case_type) })),
    eb3: eb3.map((e) => ({ id: e.id, stage: e.stage })),
    tasks,
    notes,
    legacyNotes: client.notes ?? null,
    today: todayInTexas(new Date()),
    isAdmin,
    starred,
  }
}

async function loadCase(db: Db, id: string, isAdmin: boolean): Promise<CasePeekData | null> {
  const c = await getCase(id).catch(() => null)
  if (!c) return null
  const [tasks, notes, starred] = await Promise.all([
    soft('tasks', listTasksFor(db, { kind: 'case', id }), []),
    soft('notes', listNotes(db, { kind: 'case', id }), []),
    getIsFavorite('case', id),
  ])
  const forms = ((c.case_forms ?? []) as { id: string; form_type: string; receipt_number: string | null }[]).map((f) => ({
    id: f.id,
    formType: f.form_type,
    receipt: f.receipt_number,
  }))
  return {
    kind: 'case',
    id,
    name: personName(c.primary_client),
    clientId: c.primary_client?.id ?? null,
    status: c.status,
    caseType: caseTypeLabel(c.case_type),
    forms,
    tasks,
    notes,
    legacyNotes: c.notes ?? null,
    today: todayInTexas(new Date()),
    isAdmin,
    starred,
  }
}

async function loadEb3(db: Db, id: string): Promise<Eb3PeekData | null> {
  const eb3 = await getEb3Case(id)
  if (!eb3) return null
  const [tasks, starred] = await Promise.all([
    soft('tasks', listTasksFor(db, { kind: 'eb3', id }), []),
    getIsFavorite('eb3', id),
  ])
  const events = [...eb3.events].sort((a, b) => (a.created_at < b.created_at ? 1 : -1)).slice(0, 5)
  return {
    kind: 'eb3',
    id,
    name: personName(eb3.client),
    clientId: eb3.client?.id ?? eb3.client_id ?? null,
    stage: eb3.stage,
    path: eb3.path,
    category: eb3.visa_category,
    employer: eb3.employer_name,
    priorityDate: eb3.priority_date,
    events,
    tasks,
    today: todayInTexas(new Date()),
    starred,
  }
}

async function loadLead(id: string): Promise<LeadPeekData | null> {
  const lead = await getLead(id)
  if (!lead) return null
  const [hiddenAt, starred] = await Promise.all([getLeadHiddenAt(id), getIsFavorite('lead', id)])
  return {
    kind: 'lead',
    id,
    name: lead.full_name || lead.email || 'Unnamed',
    email: lead.email,
    signedUp: lead.account_created_at ?? lead.created_at ?? null,
    journeyStage: lead.journey_stage,
    score: lead.effective_score,
    status: lead.effective_status,
    lastActive: lead.last_activity_date,
    hiddenAt,
    starred,
  }
}

/** `isAdmin` comes from the list page, which has already read it. */
export async function loadPeek(peek: Peek, isAdmin: boolean): Promise<PeekData | null> {
  try {
    if (peek.kind === 'lead') return await loadLead(peek.id)
    const db = await createClient()
    if (peek.kind === 'client') return await loadClient(db, peek.id, isAdmin)
    if (peek.kind === 'case') return await loadCase(db, peek.id, isAdmin)
    return await loadEb3(db, peek.id)
  } catch (error) {
    console.error(`[peek] ${peek.kind} failed`, error)
    return null
  }
}
