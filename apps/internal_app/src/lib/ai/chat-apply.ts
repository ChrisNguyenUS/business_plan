import type { Result } from '@/lib/jobs/types'
import { parsePeek, type Peek } from '@/lib/peek/param'
import type { PeekData } from '@/lib/peek/types'
import { validateChat } from './chat'

// Applying a confirmed proposal. The browser sends back the card's payload, but
// it is never trusted: the record is loaded again with the user's own session,
// the proposal is validated against it as if the model had just returned it,
// and only then the existing action (same checks, RLS, revalidation) runs.

type Done = Promise<Result<unknown>>

export interface ApplyDeps {
  session: () => Promise<{ id: string; isAdmin: boolean } | null>
  load: (peek: Peek, isAdmin: boolean) => Promise<PeekData | null>
  log: (line: string) => void
  actions: {
    saveClientField: (id: string, field: string, value: string) => Done
    saveEb3Field: (id: string, field: string, value: string) => Done
    saveReceiptNumber: (caseId: string, formId: string, value: string) => Done
    addNote: (record: { kind: 'client' | 'case'; id: string }, body: string) => Done
    addTask: (input: { title: string; due_on: string | null; link: { kind: 'client' | 'case' | 'eb3'; id: string } }) => Done
  }
}

export async function applyProposal(deps: ApplyDeps, peekRaw: string, proposal: unknown): Promise<Result<null>> {
  const session = await deps.session()
  if (!session) return { ok: false, error: 'Not signed in.' }
  const peek = parsePeek(peekRaw)
  if (!peek) return { ok: false, error: "This record isn't available." }
  const data = await deps.load(peek, session.isAdmin)
  if (!data) return { ok: false, error: "This record isn't available." }

  const checked = validateChat(data, { reply: '', proposals: [proposal] }).proposals[0]
  if (!checked) return { ok: false, error: 'This change is no longer valid. Ask again.' }

  const p = checked.payload
  const a = deps.actions
  let result: Result<unknown>
  if (p.type === 'field' && data.kind === 'client') result = await a.saveClientField(data.id, p.field!, p.value!)
  else if (p.type === 'field' && data.kind === 'eb3') result = await a.saveEb3Field(data.id, p.field!, p.value!)
  else if (p.type === 'receipt' && data.kind === 'case') result = await a.saveReceiptNumber(data.id, p.form_id!, p.value!)
  else if (p.type === 'note' && (data.kind === 'client' || data.kind === 'case')) result = await a.addNote({ kind: data.kind, id: data.id }, p.value!)
  else if (p.type === 'task' && data.kind !== 'lead') result = await a.addTask({ title: p.title!, due_on: p.due_on, link: { kind: data.kind, id: data.id } })
  else return { ok: false, error: 'This change is no longer valid. Ask again.' }

  deps.log(`ai.apply user=${session.id} kind=${data.kind} type=${p.type} ok=${result.ok}`)
  return result.ok ? { ok: true, value: null } : { ok: false, error: result.error }
}
