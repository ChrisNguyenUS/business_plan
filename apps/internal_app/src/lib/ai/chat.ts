import { FIELD_LABELS, parseField, type InlineField } from '@/lib/inline/fields'
import { parseNoteBody } from '@/lib/notes/validation'
import { parseDueOn, parseTaskTitle } from '@/lib/tasks/validation'
import type { PeekData } from '@/lib/peek/types'
import { allowedProposals } from './chat-context'

// The chat answer: a reply plus optional proposed changes. The model only
// suggests; every proposal is checked here against the open record, and again
// by the action that finally applies it.

export const MAX_REPLY_CHARS = 4000
export const MAX_NOTE_CHARS = 2000
export const MAX_PROPOSALS = 5

const PROPOSAL_PROPS = {
  type: { type: 'string', enum: ['field', 'receipt', 'note', 'task'] },
  field: { type: ['string', 'null'], description: 'For type field: the field key. Otherwise null.' },
  form_id: { type: ['string', 'null'], description: 'For type receipt: the form_id from the record. Otherwise null.' },
  value: { type: ['string', 'null'], description: 'For field and receipt: the new value. For note: the note text. Otherwise null.' },
  title: { type: ['string', 'null'], description: 'For type task: the task title. Otherwise null.' },
  due_on: { type: ['string', 'null'], description: 'For type task: due date as YYYY-MM-DD, or null.' },
} as const

export const CHAT_SCHEMA = {
  type: 'object',
  properties: {
    reply: { type: 'string' },
    proposals: {
      type: 'array',
      items: {
        type: 'object',
        properties: PROPOSAL_PROPS,
        required: Object.keys(PROPOSAL_PROPS),
        additionalProperties: false,
      },
    },
  },
  required: ['reply', 'proposals'],
  additionalProperties: false,
} as const

/** The normalised shape: what the card shows and what the apply action re-checks. */
export interface ProposalPayload {
  type: 'field' | 'receipt' | 'note' | 'task'
  field: string | null
  form_id: string | null
  value: string | null
  title: string | null
  due_on: string | null
}

export interface ChatProposal {
  id: string
  type: ProposalPayload['type']
  label: string
  before: string
  after: string
  payload: ProposalPayload
}

export interface ChatAnswer {
  reply: string
  proposals: ChatProposal[]
}

const EMPTY = '(empty)'
const str = (v: unknown) => (typeof v === 'string' ? v : '')

function currentField(data: PeekData, field: InlineField): string | null {
  if (data.kind === 'client') {
    if (field === 'phone') return data.phone
    if (field === 'email') return data.email
    if (field === 'a_number') return data.aNumber
  }
  if (data.kind === 'eb3') {
    if (field === 'employer_name') return data.employer
    if (field === 'priority_date') return data.priorityDate
  }
  return null
}

const same = (field: InlineField, a: string, b: string) =>
  field === 'phone' ? a.replace(/\D/g, '') === b.replace(/\D/g, '') : a.toLowerCase() === b.toLowerCase()

type Checked = Omit<ChatProposal, 'id'>

function checkOne(data: PeekData, raw: unknown): Checked | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null
  const o = raw as Record<string, unknown>
  const allowed = allowedProposals(data.kind)
  const blank = { field: null, form_id: null, value: null, title: null, due_on: null }

  switch (o.type) {
    case 'field': {
      const field = str(o.field) as InlineField
      if (!(allowed.fields as readonly string[]).includes(field)) return null
      const parsed = parseField(field, str(o.value))
      if (!parsed.ok || parsed.value === null) return null // never clears a value
      const before = currentField(data, field)
      if (before && same(field, before, parsed.value)) return null
      return {
        type: 'field',
        label: FIELD_LABELS[field],
        before: before || EMPTY,
        after: parsed.value,
        payload: { ...blank, type: 'field', field, value: parsed.value },
      }
    }
    case 'receipt': {
      if (!allowed.receipt || data.kind !== 'case') return null
      const form = data.forms.find((f) => f.id === o.form_id)
      if (!form) return null
      const parsed = parseField('receipt_number', str(o.value))
      if (!parsed.ok || parsed.value === null) return null
      if (form.receipt && form.receipt.toUpperCase() === parsed.value) return null
      return {
        type: 'receipt',
        label: `${FIELD_LABELS.receipt_number} (${form.formType})`,
        before: form.receipt || EMPTY,
        after: parsed.value,
        payload: { ...blank, type: 'receipt', form_id: form.id, value: parsed.value },
      }
    }
    case 'note': {
      if (!allowed.note) return null
      const body = parseNoteBody(o.value)
      if (!body.ok || [...body.value].length > MAX_NOTE_CHARS) return null
      return { type: 'note', label: 'Add note', before: '', after: body.value, payload: { ...blank, type: 'note', value: body.value } }
    }
    case 'task': {
      if (!allowed.task) return null
      const title = parseTaskTitle(o.title)
      if (!title.ok) return null
      const due = parseDueOn(o.due_on)
      if (!due.ok) return null
      return {
        type: 'task',
        label: 'Add task',
        before: '',
        after: due.value ? `${title.value} (due ${due.value})` : title.value,
        payload: { ...blank, type: 'task', title: title.value, due_on: due.value },
      }
    }
    default:
      return null
  }
}

/** Keeps only proposals that are valid for this record; anything else is silently dropped. */
export function validateChat(data: PeekData, raw: unknown): ChatAnswer {
  const empty: ChatAnswer = { reply: '', proposals: [] }
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return empty
  const o = raw as Record<string, unknown>
  const reply = typeof o.reply === 'string' ? o.reply.trim().slice(0, MAX_REPLY_CHARS) : ''
  const list = Array.isArray(o.proposals) ? o.proposals : []

  const seen = new Set<string>()
  const proposals: ChatProposal[] = []
  for (const item of list) {
    if (proposals.length >= MAX_PROPOSALS) break
    const checked = checkOne(data, item)
    if (!checked) continue
    const key = JSON.stringify(checked.payload)
    if (seen.has(key)) continue
    seen.add(key)
    proposals.push({ id: `p${proposals.length + 1}`, ...checked })
  }
  return { reply, proposals }
}
