// apps/crm/src/lib/ai/tools.ts
// Tool definitions the model sees. Write-tool schemas are derived from the card field specs so they never drift.
import { LOG_SPECS, PROSPECT_SPECS, isCardType, type CardType, type Spec } from './cards'
import type { ToolDefinition } from './openrouter'

export const READ_TOOLS = ['search_prospects', 'get_prospect', 'get_today'] as const
/** Metadata only: records what is left of a multi-step request. Never a card, never touches data. */
export const NOTE_STEPS_TOOL = 'note_remaining_steps'

export const isReadTool = (n: string): boolean => (READ_TOOLS as readonly string[]).includes(n)
export const isWriteTool = (n: string): n is CardType => isCardType(n)
export const isMetaTool = (n: string): boolean => n === NOTE_STEPS_TOOL

const HINTS: Record<string, string> = {
  phone: 'Phone number, 7 to 15 digits, any format',
  facebook_url: "The person's Facebook link (facebook.com, fb.com or fb.me). Never put a name or anything else here.",
  facebook_name: 'Facebook display name (not the link)',
  birth_year: 'Four-digit year',
  children_ages: 'Ages of the children, e.g. [15, 19]',
  has_spouse: 'Spouse files together',
  occurred_at: "When the conversation happened, staff member's local time YYYY-MM-DDTHH:mm. Leave out for now.",
  appointment_at: 'Appointment, local time YYYY-MM-DDTHH:mm. Only with stage "appointment".',
  follow_up_at: 'When to contact the customer again, local time YYYY-MM-DDTHH:mm. Required when outcome is "callback". Without an hour, use 09:00.',
  next_action: 'The next step, short, e.g. "Gửi bảng chi phí". Only with follow_up_at.',
  duration_minutes: 'Minutes, whole number',
  stage: 'Change the stage. Never "signed".',
  lost_reason: 'Only with stage "lost"',
  topics: 'What the customer asked about',
}

function prop(s: Spec): object {
  const description = HINTS[s.key] ?? s.label
  const values = s.options?.map((o) => o.value)
  if (s.type === 'boolean') return { type: 'boolean', description }
  if (s.key === 'children_ages') return { type: 'array', items: { type: 'integer' }, description }
  if (s.type === 'multi') return { type: 'array', items: { type: 'string', enum: values }, description }
  if (s.type === 'enum') return { type: 'string', enum: values, description }
  return { type: 'string', description }
}

const props = (specs: Spec[]): Record<string, object> => Object.fromEntries(specs.map((s) => [s.key, prop(s)]))

const PROSPECT_ID = { type: 'string', description: 'Prospect id (uuid) from a read tool' }

function def(name: string, description: string, properties: Record<string, object>, required: string[]): ToolDefinition {
  return { type: 'function', function: { name, description, parameters: { type: 'object', properties, required, additionalProperties: false } } }
}

export const TOOL_DEFINITIONS: ToolDefinition[] = [
  def('search_prospects', 'Find prospects by name, phone (any format), Facebook name. Returns up to 10 with ids.', { query: { type: 'string', description: 'Name, phone or Facebook name' } }, ['query']),
  def('get_prospect', 'Read one prospect: details, family, stage, follow-up, last 10 conversations.', { prospect_id: PROSPECT_ID }, ['prospect_id']),
  def('get_today', 'The Today list: appointments today, overdue, due to call, unclaimed new prospects.', { scope: { type: 'string', enum: ['mine', 'all'], description: '"mine" = yours plus unclaimed' } }, ['scope']),
  def(
    'create_prospect',
    'Prepare a card that creates a new prospect, for staff to check and save. facebook_url must be the person\'s Facebook link. Search first to avoid duplicates.',
    props(PROSPECT_SPECS),
    ['full_name']
  ),
  def(
    'update_prospect',
    'Prepare a card that changes details of an existing prospect (not stage). Pass only the fields that change. facebook_url must be the person\'s Facebook link.',
    { prospect_id: PROSPECT_ID, fields: { type: 'object', description: 'Only the fields to change', properties: props(PROSPECT_SPECS), additionalProperties: false } },
    ['prospect_id', 'fields']
  ),
  def(
    'log_interaction',
    'Prepare a card that logs a conversation with an existing prospect, optionally with a stage change and call-back date, for staff to check and save.',
    { prospect_id: PROSPECT_ID, ...props(LOG_SPECS) },
    ['prospect_id', 'channel']
  ),
  def(
    NOTE_STEPS_TOOL,
    'Call this together with a write tool when the staff request still has steps left after this card (for example the conversation that needs the new prospect). Give the remaining steps in one short sentence. Do not call it when this card finishes the request. It saves nothing.',
    { steps: { type: 'string', description: 'What is still to do after this card, one short sentence' } },
    ['steps']
  ),
]

