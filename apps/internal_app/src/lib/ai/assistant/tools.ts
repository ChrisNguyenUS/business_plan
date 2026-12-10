import { isUuid } from '@/lib/jobs/validation'
import { EB3_CATEGORIES, EB3_PATHS } from '@/lib/eb3/stages'
import { parseNoteBody } from '@/lib/notes/validation'
import { TASK_LINK_KINDS } from '@/lib/tasks/types'
import { parseDueOn, parseTaskTitle } from '@/lib/tasks/validation'
import { CLIENT_AI_FIELDS, type AiField } from '../fields'
import { parseValue } from '../validate'
import type { ToolDefinition } from '../openrouter'
import type { DateOrder } from '@/i18n/format'

// The assistant's tools, as pure data. Read tools are run by the server loop.
// Write tools are NEVER run there: each call becomes a card (title + editable
// fields) that only runs after staff press Create and the server re-checks it
// (evaluateCard). Anything not listed here does not exist for the model:
// no status or stage change, no delete, no email, no payment, no SSN or passport.

export const READ_TOOLS = ['search_records', 'get_record'] as const
export const WRITE_TOOLS = ['create_client', 'update_client', 'create_case', 'create_eb3_case', 'add_task', 'add_note'] as const
/** Metadata only: records what is left of a multi-step request. Never a card, never touches data. */
export const NOTE_STEPS_TOOL = 'note_remaining_steps'
export const isMetaTool = (name: string): boolean => name === NOTE_STEPS_TOOL
export type CardType = (typeof WRITE_TOOLS)[number]
export type RecordKind = 'client' | 'case' | 'eb3'

export interface RecordRef {
  kind: RecordKind
  id: string
  label?: string
}

export interface CardField {
  key: string
  label: string
  /** Normalized value; blank when the model gave nothing readable. */
  value: string
  type: 'text' | 'textarea' | 'date' | 'phone' | 'email' | 'a_number' | 'enum'
  options?: readonly string[]
  required?: boolean
  /** Current value in the record, for update cards. */
  before?: string
  /** invalid: the model's value was unreadable (kept in raw); check: readable but ambiguous. */
  flag?: 'invalid' | 'check'
  raw?: string
}

export interface CardDuplicate {
  id: string
  label: string
  sub: string | null
}

export interface AssistantCard {
  id: string
  type: CardType
  title: string
  fields: CardField[]
  recordRef?: RecordRef
  duplicates?: CardDuplicate[]
}

export const isReadTool = (name: string): boolean => (READ_TOOLS as readonly string[]).includes(name)
export const isWriteTool = (name: string): name is CardType => (WRITE_TOOLS as readonly string[]).includes(name)

/** Forms staff can open a case with (same list as the New case page). */
export const CASE_FORM_TYPES = ['n400', 'i485', 'i130', 'i765', 'i131', 'i864', 'i693'] as const

interface FieldSpec {
  key: string
  label: string
  hint: string
  type: CardField['type']
  options?: readonly string[]
  required?: boolean
}

const clientSpec = (f: AiField, required: boolean): FieldSpec => ({
  key: f.key,
  label: f.label,
  hint: f.hint,
  type: f.type,
  options: f.options,
  required,
})

const REQUIRED_CLIENT = ['first_name', 'last_name', 'date_of_birth']
const UPDATE_KEYS = ['phone', 'email', 'a_number']

const SPECS: Record<CardType, FieldSpec[]> = {
  create_client: CLIENT_AI_FIELDS.map((f) => clientSpec(f, REQUIRED_CLIENT.includes(f.key))),
  update_client: CLIENT_AI_FIELDS.filter((f) => UPDATE_KEYS.includes(f.key)).map((f) => clientSpec(f, false)),
  create_case: [
    { key: 'form_type', label: 'Form', hint: `One of: ${CASE_FORM_TYPES.join(', ')}`, type: 'enum', options: CASE_FORM_TYPES, required: true },
  ],
  create_eb3_case: [
    { key: 'path', label: 'Path', hint: 'vn_consular (consular processing, Vietnam) or us_aos (adjustment of status, US)', type: 'enum', options: EB3_PATHS, required: true },
    { key: 'category', label: 'Category', hint: 'EB3_OW (Other Workers) or EB3 (Skilled)', type: 'enum', options: EB3_CATEGORIES, required: true },
    { key: 'employer_name', label: 'Employer', hint: 'Employer name, if known', type: 'text' },
  ],
  add_task: [
    { key: 'title', label: 'Task', hint: 'What to do, short', type: 'text', required: true },
    { key: 'due_on', label: 'Due date', hint: 'YYYY-MM-DD; work it out from today\'s date', type: 'date' },
  ],
  add_note: [{ key: 'body', label: 'Note', hint: 'The note text', type: 'textarea', required: true }],
}

const TITLES: Record<CardType, string> = {
  create_client: 'New client',
  update_client: 'Update client',
  create_case: 'New case',
  create_eb3_case: 'New EB-3 case',
  add_task: 'New task',
  add_note: 'New note',
}

/** Which kind of record each card type is attached to (null: none; array: any of these). */
const REF_KINDS: Record<CardType, readonly RecordKind[] | null> = {
  create_client: null,
  update_client: ['client'],
  create_case: ['client'],
  create_eb3_case: ['client'],
  add_task: null, // optional link, checked separately
  add_note: ['client', 'case'],
}

type Checked = { ok: true; value: string; check?: boolean } | { ok: false }

function checkValue(type: CardType, spec: FieldSpec, text: string, order: DateOrder): Checked {
  if (type === 'add_task' && spec.key === 'title') {
    const r = parseTaskTitle(text)
    return r.ok ? { ok: true, value: r.value } : { ok: false }
  }
  if (type === 'add_task' && spec.key === 'due_on') {
    const r = parseDueOn(text)
    return r.ok && r.value ? { ok: true, value: r.value } : { ok: false }
  }
  if (type === 'add_note') {
    const r = parseNoteBody(text)
    return r.ok ? { ok: true, value: r.value } : { ok: false }
  }
  if (spec.key === 'employer_name') return text.length > 120 ? { ok: false } : { ok: true, value: text }
  if (spec.type === 'textarea') return { ok: false }
  const parsed = parseValue({ key: spec.key, label: spec.label, hint: spec.hint, type: spec.type, options: spec.options }, text, order)
  return parsed.ok ? { ok: true, value: parsed.value, check: parsed.ambiguous } : { ok: false }
}

const asText = (v: unknown): string =>
  typeof v === 'string' ? v.trim() : typeof v === 'number' && Number.isFinite(v) ? String(v) : ''

function evaluate(type: CardType, input: Record<string, unknown>, specs: FieldSpec[], order: DateOrder = 'MDY'): { fields: CardField[]; problems: string[] } {
  const fields: CardField[] = []
  const problems: string[] = []
  for (const spec of specs) {
    const text = asText(input[spec.key])
    const base: CardField = { key: spec.key, label: spec.label, value: '', type: spec.type }
    if (spec.options) base.options = spec.options
    if (spec.required) base.required = true
    if (text === '') {
      if (spec.required) problems.push(`${spec.label} is required.`)
    } else {
      const r = checkValue(type, spec, text, order)
      if (r.ok) {
        base.value = r.value
        if (r.check) base.flag = 'check'
      } else {
        base.flag = 'invalid'
        base.raw = text.slice(0, 200)
        problems.push(`${spec.label} is not valid.`)
        if (spec.required) problems.push(`${spec.label} is required.`)
      }
    }
    fields.push(base)
  }
  return { fields, problems }
}

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)

/** The ref that goes with the card, from the model's arguments; undefined means none, null means unusable. */
function refFromArgs(type: CardType, args: Record<string, unknown>): RecordRef | undefined | null {
  if (type === 'create_client') return undefined
  if (type === 'update_client' || type === 'create_case' || type === 'create_eb3_case') {
    return isUuid(args.client_id) ? { kind: 'client', id: args.client_id } : null
  }
  const kind = args.record_kind
  const id = args.record_id
  if (type === 'add_task') {
    if ((kind === undefined || kind === null || kind === '') && (id === undefined || id === null || id === '')) return undefined
    return (TASK_LINK_KINDS as readonly unknown[]).includes(kind) && isUuid(id) ? { kind: kind as RecordKind, id } : null
  }
  return (kind === 'client' || kind === 'case') && isUuid(id) ? { kind, id } : null
}

/**
 * One model tool call → one card, or null when the call is unusable (unknown
 * tool, bad ids, nothing to do). Bad values do not drop the card: they stay blank
 * and flagged so staff can type them in.
 */
export function toCard(call: { id: string; name: string; arguments: unknown }, newId: () => string, order: DateOrder = 'MDY'): AssistantCard | null {
  if (!isWriteTool(call.name) || !isObject(call.arguments)) return null
  const type = call.name
  const args = call.arguments
  const ref = refFromArgs(type, args)
  if (ref === null) return null

  let input = args
  let specs = SPECS[type]
  if (type === 'update_client') {
    if (!isObject(args.fields)) return null
    input = args.fields
    specs = specs.filter((s) => asText(input[s.key]) !== '')
    if (specs.length === 0) return null
  }
  const { fields } = evaluate(type, input, specs, order)
  const card: AssistantCard = { id: newId(), type, title: TITLES[type], fields }
  if (ref) card.recordRef = ref
  return card
}

export type CardCheck = { ok: true; values: Record<string, string> } | { ok: false; error: string }

/**
 * What the browser sends back on Create is only a set of edited values and a
 * record ref. They are re-checked here with the same parsers as the forms; keys
 * not in the card's spec are dropped, blank optional fields are omitted.
 */
export function evaluateCard(type: CardType, submitted: Record<string, string>, ref: { kind: string; id: string } | null): CardCheck {
  if (!isWriteTool(type)) return { ok: false, error: 'This change is not available.' }

  const kinds = REF_KINDS[type]
  if (type === 'create_client') {
    if (ref) return { ok: false, error: 'This change is not valid.' }
  } else if (type === 'add_task') {
    if (ref && !((TASK_LINK_KINDS as readonly string[]).includes(ref.kind) && isUuid(ref.id))) {
      return { ok: false, error: 'Unknown record.' }
    }
  } else if (!ref || !kinds?.includes(ref.kind as RecordKind) || !isUuid(ref.id)) {
    return { ok: false, error: 'Unknown record.' }
  }

  let specs = SPECS[type]
  if (type === 'update_client') specs = specs.filter((s) => asText(submitted[s.key]) !== '')
  const { fields, problems } = evaluate(type, submitted, specs)
  if (problems.length > 0) return { ok: false, error: problems[0] }
  const values: Record<string, string> = {}
  for (const f of fields) if (f.value !== '') values[f.key] = f.value
  if (type === 'update_client' && Object.keys(values).length === 0) return { ok: false, error: 'Nothing to change.' }
  return { ok: true, values }
}

function stringProps(specs: FieldSpec[]) {
  const props: Record<string, { type: 'string'; description: string; enum?: readonly string[] }> = {}
  for (const s of specs) {
    const description = s.key === 'date_of_birth' ? `Date of birth. ${DATE_VERBATIM_RULE}` : s.hint
    props[s.key] = { type: 'string', description, ...(s.options ? { enum: s.options } : {}) }
  }
  return props
}

/** Dates are copied as typed; the server parses them and flags day/month ambiguity. */
export const DATE_VERBATIM_RULE =
  'Copy the date exactly as the user wrote it (for example "2/3/1943"). Do NOT convert it to YYYY-MM-DD and do not swap day and month: the server reads it and asks staff to check ambiguous dates.'

const UUID_PROP = (what: string) => ({ type: 'string', description: `${what} (uuid from a search_records or get_record result)` })

const def = (name: string, description: string, properties: object, required: string[]): ToolDefinition => ({
  type: 'function',
  function: { name, description, parameters: { type: 'object', properties, required, additionalProperties: false } },
})

export const TOOL_DEFINITIONS: ToolDefinition[] = [
  def(
    'search_records',
    'Look up clients, cases, EB-3 cases and leads by name, phone, email, A-Number or receipt number. Returns up to five hits per kind with ids.',
    { query: { type: 'string', description: 'Name, phone, email, A-Number or receipt number' } },
    ['query']
  ),
  def(
    'get_record',
    'Read one record (what the side panel shows: contact data, cases, tasks, notes). Use the id from a search result.',
    { kind: { type: 'string', enum: ['client', 'case', 'eb3', 'lead'] }, id: UUID_PROP('Record id') },
    ['kind', 'id']
  ),
  def(
    'create_client',
    'Prepare a new client for staff to confirm. Copy values exactly as written; leave out what was not given (never guess). Dates exactly as written in the message (e.g. "2/3/1943"), never converted.',
    stringProps(SPECS.create_client),
    ['first_name', 'last_name']
  ),
  def(
    'update_client',
    'Prepare a change to a client\'s phone, email or A-Number for staff to confirm. Only fields the staff member asked to change.',
    {
      client_id: UUID_PROP('Client id'),
      fields: { type: 'object', properties: stringProps(SPECS.update_client), additionalProperties: false },
    },
    ['client_id', 'fields']
  ),
  def(
    'create_case',
    'Prepare a new immigration case (one form) for an existing client, for staff to confirm.',
    { client_id: UUID_PROP('Client id'), ...stringProps(SPECS.create_case) },
    ['client_id', 'form_type']
  ),
  def(
    'create_eb3_case',
    'Prepare a new EB-3 case for an existing client, for staff to confirm.',
    { client_id: UUID_PROP('Client id'), ...stringProps(SPECS.create_eb3_case) },
    ['client_id', 'path', 'category']
  ),
  def(
    'add_task',
    'Prepare a task (reminder) for the staff member, optionally linked to a client, case or EB-3 case. Give record_kind and record_id together or not at all.',
    {
      ...stringProps(SPECS.add_task),
      record_kind: { type: 'string', enum: ['client', 'case', 'eb3'] },
      record_id: UUID_PROP('Linked record id'),
    },
    ['title']
  ),
  def(
    NOTE_STEPS_TOOL,
    'Call this together with a write tool when the staff request still has steps left after this card (for example the case that needs the new client). Give the remaining steps in one short sentence. Do not call it when this card finishes the request. It saves nothing.',
    { steps: { type: 'string', description: 'What is still to do after this card, one short sentence' } },
    ['steps']
  ),
  def(
    'add_note',
    'Prepare a note on a client or a case, for staff to confirm.',
    { record_kind: { type: 'string', enum: ['client', 'case'] }, record_id: UUID_PROP('Record id'), ...stringProps(SPECS.add_note) },
    ['record_kind', 'record_id', 'body']
  ),
]

/** The field spec keys of a card type, for the UI and prompts. */
export function cardFieldKeys(type: CardType): string[] {
  return SPECS[type].map((s) => s.key)
}
