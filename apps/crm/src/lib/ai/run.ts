// apps/crm/src/lib/ai/run.ts
// The server loop of the CRM assistant, every dependency injected. Reads run here with the
// signed-in user's session. Writes never run here: each write tool call becomes a card, and
// only confirmAssistantCard saves anything.
import { vi } from '@/i18n/vi'
import { searchProspects } from '@/lib/crm/list'
import { buildToday } from '@/lib/crm/today'
import type { FollowUpTask, Interaction, Prospect, Result, StageEvent, TeamMember } from '@/lib/crm/types'
import { PROSPECT_SPECS, toCard, type AssistantCard, type CardDuplicate } from './cards'
import { prospectText, searchText, todayText } from './context'
import type { ToolCall, ToolChatMessage, ToolCompletion, ToolDefinition } from './openrouter'
import { assistantSystemPrompt } from './prompt'
import { NOTE_STEPS_TOOL, TOOL_DEFINITIONS, isMetaTool, isReadTool, isWriteTool } from './tools'

export const MAX_MESSAGE_CHARS = 2000
export const MAX_TURNS = 16
export const MAX_ROUNDS = 4
const MAX_CARDS = 5
const MAX_RESULT_CHARS = 6000
const MAX_STEPS_CHARS = 500

export interface AssistantMessage {
  role: 'user' | 'assistant'
  content: string
}

export interface AssistantAnswer {
  reply: string
  cards: AssistantCard[]
  /** Steps the model says are left after these cards (only with cards). */
  remaining?: string
}

export interface AssistantDeps {
  session: () => Promise<Session | null>
  configured: () => boolean
  allow: (userId: string) => boolean
  listProspects: () => Promise<Prospect[]>
  getDetail: (id: string) => Promise<{ prospect: Prospect; interactions: Interaction[]; events: StageEvent[]; followUps: FollowUpTask[] } | null>
  team: () => Promise<TeamMember[]>
  lastQuestions: () => Promise<Map<string, string>>
  openFollowUps: () => Promise<FollowUpTask[]>
  duplicates: (phone: string | null, facebookUrl: string | null, email?: string | null) => Promise<CardDuplicate[]>
  complete: (opts: { system: string; messages: ToolChatMessage[]; tools: ToolDefinition[] }) => Promise<Result<ToolCompletion>>
  model: () => string
  log: (line: string) => void
  now: () => Date
  newId: () => string
}

type Session = { id: string; isAdmin: boolean; tz: string }

/** "2026-12-16 (Thứ Tư)": today's date in the staff member's zone, for the system prompt. */
export function zoneToday(now: Date, tz: string): string {
  const day = new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' }).format(now)
  const weekday = new Intl.DateTimeFormat('vi-VN', { timeZone: tz, weekday: 'long' }).format(now)
  return `${day} (${weekday})`
}

function cleanMessages(raw: unknown): ToolChatMessage[] | null {
  if (!Array.isArray(raw) || raw.length === 0) return null
  const turns: AssistantMessage[] = []
  for (const m of raw.slice(-MAX_TURNS)) {
    const role = (m as { role?: unknown } | null)?.role
    const content = (m as { content?: unknown } | null)?.content
    if ((role !== 'user' && role !== 'assistant') || typeof content !== 'string') return null
    turns.push({ role, content: content.trim() })
  }
  const last = turns[turns.length - 1]
  if (last.role !== 'user' || last.content === '' || [...last.content].length > MAX_MESSAGE_CHARS) return null
  const out: AssistantMessage[] = []
  for (const t of turns) {
    if (t.content === '') continue
    const content = t.content.slice(0, 4000)
    const prev = out[out.length - 1]
    // Result notes sit next to the assistant reply: one turn.
    if (prev && prev.role === t.role) prev.content = `${prev.content}\n${content}`
    else out.push({ role: t.role, content })
  }
  // Trimming can leave an assistant turn first; providers expect a user turn after the system message.
  while (out.length > 0 && out[0].role !== 'user') out.shift()
  return out
}

function stepsFrom(call: ToolCall): string {
  const raw = (call.arguments as { steps?: unknown } | null)?.steps
  return typeof raw === 'string' ? raw.trim().slice(0, MAX_STEPS_CHARS) : ''
}

const clip = (s: string) => (s.length > MAX_RESULT_CHARS ? `${s.slice(0, MAX_RESULT_CHARS - 1)}…` : s)
/** Stored text is data: a stored '</data>' must not end the wrapper early. */
const wrap = (text: string) => `<data>\n${clip(text.replace(/</g, '‹'))}\n</data>`

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i
const NO_PROSPECT = 'Không có khách này.'

async function runRead(deps: AssistantDeps, session: Session, call: ToolCall): Promise<string> {
  const args = (call.arguments ?? {}) as Record<string, unknown>
  const now = deps.now()
  if (call.name === 'search_prospects') {
    if (typeof args.query !== 'string' || args.query.trim() === '') return 'Invalid arguments: query is required.'
    const [rows, team] = await Promise.all([deps.listProspects(), deps.team()])
    return wrap(searchText(searchProspects(rows, args.query).slice(0, 10), team, now, session.tz))
  }
  if (call.name === 'get_prospect') {
    if (typeof args.prospect_id !== 'string' || !UUID.test(args.prospect_id)) return NO_PROSPECT
    const [detail, team] = await Promise.all([deps.getDetail(args.prospect_id), deps.team()])
    return detail ? wrap(prospectText(detail, team, now, session.tz)) : NO_PROSPECT
  }
  // get_today
  const [rows, questions, team, open] = await Promise.all([deps.listProspects(), deps.lastQuestions(), deps.team(), deps.openFollowUps()])
  const tasks = new Map(open.map((t) => [t.prospect_id, t]))
  const sections = buildToday(rows, questions, now, args.scope === 'all' ? null : session.id, { tz: session.tz, tasks })
  return wrap(todayText(sections, now, session.tz, team))
}

function labelFor(key: string, p: Prospect): string {
  if (key === 'has_spouse') return p.has_spouse ? 'Có' : 'Không'
  if (key === 'children_ages') return p.children_ages.join(', ')
  const raw = (p as unknown as Record<string, unknown>)[key]
  if (raw === null || raw === undefined || raw === '') return ''
  const value = String(raw)
  const option = PROSPECT_SPECS.find((s) => s.key === key)?.options?.find((o) => o.value === value)
  return option ? option.label : value
}

/** Checks the card's prospect with the user's own session (RLS) and adds what staff need to see. */
async function finishCard(deps: AssistantDeps, card: AssistantCard): Promise<AssistantCard | null> {
  if (card.type === 'create_prospect') {
    const value = (key: string) => card.fields.find((f) => f.key === key)?.value || null
    const duplicates = await deps.duplicates(value('phone'), value('facebook_url'), value('email'))
    return duplicates.length > 0 ? { ...card, duplicates } : card
  }
  if (!card.prospectId) return null
  const detail = await deps.getDetail(card.prospectId)
  if (!detail) return null
  const next: AssistantCard = { ...card, prospectName: detail.prospect.full_name }
  if (card.type === 'update_prospect') {
    next.fields = card.fields.map((f) => ({ ...f, before: labelFor(f.key, detail.prospect) }))
  }
  return next
}

export async function askAssistant(deps: AssistantDeps, raw: unknown): Promise<Result<AssistantAnswer>> {
  const session = await deps.session()
  if (!session) return { ok: false, error: vi.ai.notSignedIn }
  if (!deps.configured()) return { ok: false, error: vi.ai.notConfigured }
  const turns = cleanMessages(raw)
  if (!turns) return { ok: false, error: vi.ai.tooLong }
  if (!deps.allow(session.id)) return { ok: false, error: vi.ai.limit }

  const started = deps.now().getTime()
  const system = assistantSystemPrompt(zoneToday(deps.now(), session.tz), session.tz)
  const messages: ToolChatMessage[] = [...turns]
  const toolNames: string[] = []
  let tokens = 0
  let sawTokens = false
  let remaining = ''
  const head = `ai.assistant user=${session.id} model=${deps.model()}`
  const done = (extra: string) =>
    deps.log(`${head} ${extra} tokens=${sawTokens ? tokens : 'n/a'} ms=${deps.now().getTime() - started} tools=${toolNames.join(',')}`)

  for (let round = 1; round <= MAX_ROUNDS; round++) {
    const res = await deps.complete({ system, messages, tools: TOOL_DEFINITIONS })
    if (!res.ok) {
      done(`ok=false rounds=${round} cards=0`)
      return { ok: false, error: vi.ai.failed }
    }
    const { content, toolCalls, totalTokens } = res.value
    if (totalTokens !== null) {
      tokens += totalTokens
      sawTokens = true
    }
    toolNames.push(...toolCalls.map((c) => c.name))

    const reads = toolCalls.filter((c) => isReadTool(c.name))
    const writes = toolCalls.filter((c) => isWriteTool(c.name))
    for (const c of toolCalls) if (c.name === NOTE_STEPS_TOOL) remaining = stepsFrom(c)

    if (writes.length > 0 || reads.length === 0) {
      // Writes (or nothing usable) end the loop. Mixed reads are not run.
      const cards: AssistantCard[] = []
      let dropped = toolCalls.filter((c) => !isMetaTool(c.name)).length - writes.length - reads.length
      for (const call of writes.slice(0, MAX_CARDS)) {
        const args = (call.arguments ?? {}) as Record<string, unknown>
        const base = isWriteTool(call.name) ? toCard(call.name, args, deps.newId, deps.now(), session.tz) : null
        const card = base ? await finishCard(deps, base) : null
        if (card) cards.push(card)
        else dropped++
      }
      dropped += Math.max(0, writes.length - MAX_CARDS)
      let reply = content ?? (cards.length > 0 ? vi.ai.cardReply : '')
      if (dropped > 0) reply = reply === '' ? vi.ai.dropped(dropped) : `${reply}\n\n${vi.ai.dropped(dropped)}`
      if (reply === '') {
        done(`ok=false rounds=${round} cards=0`)
        return { ok: false, error: vi.ai.failed }
      }
      done(`ok=true rounds=${round} cards=${cards.length}`)
      return { ok: true, value: remaining !== '' && cards.length > 0 ? { reply, cards, remaining } : { reply, cards } }
    }

    messages.push({
      role: 'assistant',
      content,
      tool_calls: toolCalls.map((c) => ({ id: c.id, type: 'function', function: { name: c.name, arguments: JSON.stringify(c.arguments ?? {}) } })),
    })
    for (const call of toolCalls) {
      const text = isReadTool(call.name) ? await runRead(deps, session, call) : isMetaTool(call.name) ? 'Noted.' : 'Unknown tool.'
      messages.push({ role: 'tool', tool_call_id: call.id, content: text })
    }
  }

  done(`ok=true rounds=${MAX_ROUNDS} cards=0 capped=true`)
  return { ok: true, value: { reply: vi.ai.gaveUp, cards: [] } }
}
