import type { InlineField } from '@/lib/inline/fields'
import type { PeekKind } from '@/lib/peek/param'
import type { PeekData } from '@/lib/peek/types'

// What the model may know about the open record: only what the side panel has
// already loaded. PeekData carries no SSN and no passport number; keep it so.

export const MAX_CONTEXT_CHARS = 8000
const NOTE_CHARS = 300
const MAX_NOTES = 10
const MAX_EVENTS = 5

export interface AllowedProposals {
  fields: readonly InlineField[]
  receipt: boolean
  note: boolean
  task: boolean
}

// Case status and EB-3 stage are deliberately absent: changing them can email
// the client. Leads are questions only.
const ALLOWED: Record<PeekKind, AllowedProposals> = {
  client: { fields: ['phone', 'email', 'a_number'], receipt: false, note: true, task: true },
  case: { fields: [], receipt: true, note: true, task: true },
  eb3: { fields: ['employer_name', 'priority_date'], receipt: false, note: false, task: true },
  lead: { fields: [], receipt: false, note: false, task: false },
}

export function allowedProposals(kind: PeekKind): AllowedProposals {
  return ALLOWED[kind]
}

const val = (v: string | number | null | undefined) => (v === null || v === undefined || v === '' ? '(empty)' : String(v))
const clip = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1)}…` : s)
const oneLine = (s: string) => s.replace(/\s+/g, ' ').trim()

function section(title: string, lines: string[]): string[] {
  return lines.length === 0 ? [`${title}: none`] : [`${title}:`, ...lines.map((l) => `- ${l}`)]
}

function tasksAndNotes(data: Exclude<PeekData, { kind: 'lead' }>): string[] {
  const open = data.tasks.filter((t) => !t.done_at).map((t) => `${t.title}${t.due_on ? ` (due ${t.due_on})` : ''}`)
  const out = section('Open tasks', open)
  if ('notes' in data) {
    out.push(
      ...section(
        `Notes (newest ${MAX_NOTES})`,
        data.notes.slice(0, MAX_NOTES).map((n) => `${n.created_at.slice(0, 10)}: ${clip(oneLine(n.body), NOTE_CHARS)}`)
      )
    )
    if (data.legacyNotes) out.push(`Older notes text: ${clip(oneLine(data.legacyNotes), NOTE_CHARS)}`)
  }
  return out
}

export function buildRecordContext(data: PeekData): string {
  let lines: string[]
  switch (data.kind) {
    case 'client':
      lines = [
        `Record type: client`,
        `Name: ${data.name}`,
        `Phone: ${val(data.phone)}`,
        `Email: ${val(data.email)}`,
        `A-Number: ${val(data.aNumber)}`,
        `Date of birth: ${val(data.dateOfBirth)}`,
        `Address: ${clip(val(data.address), NOTE_CHARS)}`,
        ...section('Cases', data.cases.map((c) => `${c.caseType}, status ${c.status}`)),
        ...section('EB-3 cases', data.eb3.map((e) => `stage ${e.stage}`)),
        ...tasksAndNotes(data),
      ]
      break
    case 'case':
      lines = [
        `Record type: case`,
        `Client: ${data.name}`,
        `Case type: ${data.caseType}`,
        `Status: ${data.status}`,
        ...section(
          'Forms',
          data.forms.map((f) => `${f.formType} form_id=${f.id} Receipt: ${val(f.receipt)}`)
        ),
        ...tasksAndNotes(data),
      ]
      break
    case 'eb3':
      lines = [
        `Record type: EB-3 case`,
        `Client: ${data.name}`,
        `Stage: ${data.stage}`,
        `Path: ${data.path}`,
        `Category: ${data.category}`,
        `Employer: ${val(data.employer)}`,
        `Priority date: ${val(data.priorityDate)}`,
        ...section(
          `Latest events (${MAX_EVENTS})`,
          data.events.slice(0, MAX_EVENTS).map((e) => `${e.created_at.slice(0, 10)} ${e.kind}${e.body ? `: ${clip(oneLine(e.body), NOTE_CHARS)}` : ''}`)
        ),
        ...tasksAndNotes(data),
      ]
      break
    case 'lead':
      lines = [
        `Record type: lead`,
        `Name: ${data.name}`,
        `Email: ${val(data.email)}`,
        `Signed up: ${val(data.signedUp)}`,
        `Journey stage: ${val(data.journeyStage)}`,
        `Score: ${data.score}`,
        `Status: ${data.status}`,
        `Last active: ${val(data.lastActive)}`,
        `Hidden: ${data.hiddenAt ? 'yes' : 'no'}`,
      ]
      break
  }
  if (data.kind !== 'lead') lines.push(`Today: ${data.today}`)
  return clip(lines.join('\n'), MAX_CONTEXT_CHARS)
}

