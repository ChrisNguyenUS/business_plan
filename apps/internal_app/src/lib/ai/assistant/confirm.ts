import type { Result } from '@/lib/jobs/types'
import { recordHref, type Peek } from '@/lib/peek/param'
import type { PeekData } from '@/lib/peek/types'
import { FIELD_LABELS, type ClientField } from '@/lib/inline/fields'
import { evaluateCard, isWriteTool, type CardType, type RecordRef } from './tools'

// Create / Confirm on an assistant card. What the browser sends is only a card
// type, a record ref and the (possibly edited) field values. Nothing in it is
// trusted: the values are re-parsed with the same rules as the forms, the
// record is loaded again with the signed-in user's own session, and only then
// the existing action runs (same validation, RLS and revalidation as the forms).

type Done = Promise<Result<unknown>>

export interface ConfirmDeps {
  session: () => Promise<{ id: string; isAdmin: boolean } | null>
  load: (peek: Peek, isAdmin: boolean) => Promise<PeekData | null>
  log: (line: string) => void
  actions: {
    createClient: (formData: FormData) => Promise<{ id: string; alreadyConverted: boolean }>
    createCase: (formData: FormData) => Promise<string>
    createEb3Case: (formData: FormData) => Promise<Result<{ id: string }>>
    saveClientField: (id: string, field: string, value: string) => Done
    saveEb3Field: (id: string, field: string, value: string) => Done
    addTask: (input: { title: string; due_on: string | null; link: { kind: 'client' | 'case' | 'eb3'; id: string } | null }) => Promise<Result<{ id: string }>>
    addNote: (record: { kind: 'client' | 'case'; id: string }, body: string) => Done
  }
}

export interface Created {
  kind: 'client' | 'case' | 'eb3' | 'task' | 'note'
  id: string | null
  /** Where "Open" goes; null for a task that is not linked to a record. */
  href: string | null
  /** One line for the conversation, so the model can use the new id in the next step. */
  summary: string
}

const UNAVAILABLE = { ok: false, error: "This record isn't available." } as const
const INVALID = { ok: false, error: 'This change is not valid.' } as const

function parseCard(raw: unknown): { type: CardType; values: Record<string, string>; ref: { kind: string; id: string } | null } | null {
  if (!raw || typeof raw !== 'object') return null
  const c = raw as { type?: unknown; fields?: unknown; recordRef?: unknown }
  if (typeof c.type !== 'string' || !isWriteTool(c.type) || !Array.isArray(c.fields)) return null
  const values: Record<string, string> = {}
  for (const f of c.fields) {
    const key = (f as { key?: unknown } | null)?.key
    const value = (f as { value?: unknown } | null)?.value
    if (typeof key === 'string' && typeof value === 'string' && !(key in values)) values[key] = value
  }
  const r = c.recordRef as { kind?: unknown; id?: unknown } | null | undefined
  const ref = r && typeof r === 'object' && typeof r.kind === 'string' && typeof r.id === 'string' ? { kind: r.kind, id: r.id } : null
  if (c.recordRef && !ref) return null
  return { type: c.type, values, ref }
}

const CLIENT_FORM_KEYS = [
  'first_name', 'middle_name', 'last_name', 'date_of_birth', 'country_of_birth', 'citizenship_country', 'a_number',
  'marital_status', 'phone', 'email', 'preferred_language', 'address_street', 'address_city', 'address_state', 'address_zip', 'address_country',
]

function clientForm(values: Record<string, string>): FormData {
  const fd = new FormData()
  for (const key of CLIENT_FORM_KEYS) if (values[key]) fd.set(key, values[key])
  if (values.address_country) fd.set('address_abroad', 'on')
  return fd
}

function form(entries: [string, string][]): FormData {
  const fd = new FormData()
  for (const [k, v] of entries) fd.append(k, v)
  return fd
}

async function perform(
  deps: ConfirmDeps,
  type: CardType,
  values: Record<string, string>,
  ref: RecordRef | null,
  name: string
): Promise<Result<Created>> {
  const a = deps.actions
  switch (type) {
    case 'create_client': {
      const full = [values.first_name, values.last_name].join(' ')
      try {
        const r = await a.createClient(clientForm(values))
        return { ok: true, value: { kind: 'client', id: r.id, href: `/clients/${r.id}`, summary: `Created client ${full} (id ${r.id}).` } }
      } catch {
        return { ok: false, error: 'Could not create the client. Try again.' }
      }
    }
    case 'create_case': {
      try {
        const id = await a.createCase(form([['case_type', 'simple'], ['primary_client_id', ref!.id], ['form_types', values.form_type]]))
        return { ok: true, value: { kind: 'case', id, href: `/cases/${id}`, summary: `Created ${values.form_type.toUpperCase()} case for ${name} (id ${id}).` } }
      } catch {
        return { ok: false, error: 'Could not create the case. Try again.' }
      }
    }
    case 'create_eb3_case': {
      const r = await a.createEb3Case(form([['client_id', ref!.id], ['path', values.path], ['visa_category', values.category]]))
      if (!r.ok) return r
      const id = r.value.id
      let summary = `Created EB-3 case for ${name} (id ${id}).`
      if (values.employer_name) {
        const e = await a.saveEb3Field(id, 'employer_name', values.employer_name)
        if (!e.ok) summary += ' The employer was not saved; add it on the case.'
      }
      return { ok: true, value: { kind: 'eb3', id, href: `/eb3/${id}`, summary } }
    }
    case 'update_client': {
      const saved: string[] = []
      for (const key of ['phone', 'email', 'a_number'] as const) {
        if (!values[key]) continue
        const r = await a.saveClientField(ref!.id, key, values[key])
        if (!r.ok) {
          const done = saved.length > 0 ? ` Already saved: ${saved.join(', ')}.` : ''
          return { ok: false, error: `${FIELD_LABELS[key as ClientField]}: ${r.error}${done}` }
        }
        saved.push(FIELD_LABELS[key as ClientField])
      }
      return { ok: true, value: { kind: 'client', id: ref!.id, href: `/clients/${ref!.id}`, summary: `Updated ${saved.join(', ')} for ${name}.` } }
    }
    case 'add_task': {
      const link = ref ? { kind: ref.kind, id: ref.id } : null
      const r = await a.addTask({ title: values.title, due_on: values.due_on ?? null, link })
      if (!r.ok) return r
      return {
        ok: true,
        value: { kind: 'task', id: r.value.id, href: ref ? recordHref(ref) : null, summary: `Added task "${values.title}"${ref ? ` on ${name}` : ''}.` },
      }
    }
    case 'add_note': {
      const r = await a.addNote({ kind: ref!.kind as 'client' | 'case', id: ref!.id }, values.body)
      if (!r.ok) return r
      return { ok: true, value: { kind: 'note', id: null, href: recordHref(ref!), summary: `Added a note on ${name}.` } }
    }
  }
}

export async function confirmCard(deps: ConfirmDeps, raw: unknown): Promise<Result<Created>> {
  const session = await deps.session()
  if (!session) return { ok: false, error: 'Not signed in.' }
  const card = parseCard(raw)
  if (!card) return INVALID

  const checked = evaluateCard(card.type, card.values, card.ref)
  if (!checked.ok) return checked

  let ref: RecordRef | null = null
  let name = ''
  if (card.ref) {
    const kind = card.ref.kind as RecordRef['kind']
    const data = await deps.load({ kind, id: card.ref.id }, session.isAdmin)
    if (!data || data.kind !== kind) return UNAVAILABLE
    ref = { kind, id: card.ref.id }
    name = data.name
  }

  const result = await perform(deps, card.type, checked.values, ref, name)
  deps.log(`ai.confirm user=${session.id} type=${card.type} ok=${result.ok}`)
  return result
}
