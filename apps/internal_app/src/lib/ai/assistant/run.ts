import type { Result } from '@/lib/jobs/types'
import { parsePeek, type Peek } from '@/lib/peek/param'
import type { PeekData } from '@/lib/peek/types'
import type { SearchHits } from '@/lib/search/types'
import { buildRecordContext } from '../chat-context'
import type { ToolCall, ToolChatMessage, ToolCompletion, ToolDefinition } from '../openrouter'
import { assistantSystemPrompt } from './prompt'
import { dateOrderFor } from '@/i18n/format'
import type { Lang } from '@/i18n/lang'
import { NOTE_STEPS_TOOL, TOOL_DEFINITIONS, isMetaTool, isReadTool, isWriteTool, toCard, type AssistantCard, type CardDuplicate } from './tools'

// The server loop of the global assistant, every dependency injected. Reads run
// here with the signed-in user's session. Writes never run here: each write
// tool call becomes a card, and only confirmAssistantCard saves anything.

export const MAX_MESSAGE_CHARS = 2000
export const MAX_TURNS = 16
export const MAX_ROUNDS = 4
const MAX_CARDS = 5
const MAX_RESULT_CHARS = 6000

export interface AssistantMessage {
  role: 'user' | 'assistant'
  content: string
}

export interface AssistantAnswer {
  reply: string
  cards: AssistantCard[]
  /** Steps the model says are left after these cards (only with cards). The browser may continue once a card is saved. */
  remaining?: string
}

export interface AssistantDeps {
  session: () => Promise<{ id: string; isAdmin: boolean } | null>
  configured: () => boolean
  allow: (userId: string) => boolean
  search: (query: string) => Promise<Result<SearchHits>>
  load: (peek: Peek, isAdmin: boolean) => Promise<PeekData | null>
  complete: (opts: { system: string; messages: ToolChatMessage[]; tools: ToolDefinition[] }) => Promise<Result<ToolCompletion>>
  model: () => string
  log: (line: string) => void
  now: () => number
  newId: () => string
  today: () => string
  /** The staff member's UI language, from the server-side cookie (never from the browser's request). English when omitted. */
  staffLang?: () => Lang
}

const FAILED = 'The assistant could not answer right now. Try again.'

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
    // Result notes ("Created client ...") sit next to the assistant reply: one turn.
    if (prev && prev.role === t.role) prev.content = `${prev.content}\n${content}`
    else out.push({ role: t.role, content })
  }
  // Trimming can leave an assistant turn first; providers expect a user turn after the system message.
  while (out.length > 0 && out[0].role !== 'user') out.shift()
  return out
}

const MAX_STEPS_CHARS = 500

function stepsFrom(call: ToolCall): string {
  const raw = (call.arguments as { steps?: unknown } | null)?.steps
  return typeof raw === 'string' ? raw.trim().slice(0, MAX_STEPS_CHARS) : ''
}

const clip = (s: string) => (s.length > MAX_RESULT_CHARS ? `${s.slice(0, MAX_RESULT_CHARS - 1)}…` : s)

function hitsText(hits: SearchHits): string {
  const lines: string[] = []
  for (const [kind, list] of [['client', hits.clients], ['case', hits.cases], ['eb3', hits.eb3], ['lead', hits.leads]] as const) {
    for (const h of list) lines.push(`${kind} id=${h.id} ${h.label}${h.sub ? ` (${h.sub})` : ''}`)
  }
  return lines.length > 0 ? lines.join('\n') : 'No matches.'
}

/** Record text is data: a stored '</record>' must not end the wrapper early. */
const escapeTags = (text: string) => text.replace(/</g, '‹')

async function runRead(deps: AssistantDeps, session: { isAdmin: boolean }, call: ToolCall): Promise<string> {
  const args = (call.arguments ?? {}) as Record<string, unknown>
  if (call.name === 'search_records') {
    if (typeof args.query !== 'string' || args.query.trim() === '') return 'Invalid arguments: query is required.'
    const r = await deps.search(args.query)
    return r.ok ? `<data>\n${escapeTags(clip(hitsText(r.value)))}\n</data>` : 'Search failed. Try again or answer without it.'
  }
  const peek = parsePeek(`${String(args.kind)}:${String(args.id)}`)
  if (!peek) return 'Invalid arguments: kind and id are required.'
  const data = await deps.load(peek, session.isAdmin)
  return data ? `<record>\n${escapeTags(clip(buildRecordContext(data)))}\n</record>` : 'This record is not available.'
}

const PHONE_KEYS = ['phone', 'email'] as const

async function findDuplicates(deps: AssistantDeps, card: AssistantCard): Promise<CardDuplicate[]> {
  const value = (key: string) => card.fields.find((f) => f.key === key)?.value ?? ''
  const name = `${value('first_name')} ${value('last_name')}`.trim()
  const terms = [...PHONE_KEYS.map(value), name].filter((t) => t !== '')
  const results = await Promise.all(terms.map((t) => deps.search(t).catch(() => null)))
  const seen = new Set<string>()
  const out: CardDuplicate[] = []
  for (const r of results) {
    if (!r || !r.ok) continue
    for (const h of r.value.clients) {
      if (seen.has(h.id)) continue
      seen.add(h.id)
      out.push({ id: h.id, label: h.label, sub: h.sub })
    }
  }
  return out.slice(0, 5)
}

/** Checks the card's record with the user's own session (RLS) and adds what staff need to see. */
async function finishCard(deps: AssistantDeps, session: { isAdmin: boolean }, card: AssistantCard): Promise<AssistantCard | null> {
  if (card.type === 'create_client') {
    const duplicates = await findDuplicates(deps, card)
    return duplicates.length > 0 ? { ...card, duplicates } : card
  }
  const ref = card.recordRef
  if (!ref) return card
  const data = await deps.load({ kind: ref.kind, id: ref.id }, session.isAdmin)
  if (!data || data.kind !== ref.kind) return null
  const next: AssistantCard = { ...card, recordRef: { ...ref, label: data.name } }
  if (card.type === 'update_client' && data.kind === 'client') {
    const current: Record<string, string | null> = { phone: data.phone, email: data.email, a_number: data.aNumber }
    next.fields = card.fields.map((f) => ({ ...f, before: current[f.key] ?? '' }))
  }
  return next
}

const DEFAULT_CARD_REPLY = 'Kiểm tra thẻ bên dưới rồi bấm Create.'
const GAVE_UP = 'Mình chưa tìm ra câu trả lời. Bạn thử nói cụ thể hơn (tên, số điện thoại…).'

export async function askAssistant(deps: AssistantDeps, raw: AssistantMessage[]): Promise<Result<AssistantAnswer>> {
  const session = await deps.session()
  if (!session) return { ok: false, error: 'Not signed in.' }
  if (!deps.configured()) return { ok: false, error: 'AI is not set up on this server.' }
  const turns = cleanMessages(raw)
  if (!turns) return { ok: false, error: 'Type a message (at most 2000 characters).' }
  if (!deps.allow(session.id)) return { ok: false, error: 'Daily AI limit reached. Try again tomorrow.' }

  const started = deps.now()
  const lang = deps.staffLang?.() ?? 'en'
  const order = dateOrderFor(lang)
  const system = assistantSystemPrompt(deps.today(), lang)
  const messages: ToolChatMessage[] = [...turns]
  const toolNames: string[] = []
  let tokens = 0
  let sawTokens = false
  let remaining = ''
  const head = `ai.assistant user=${session.id} model=${deps.model()}`
  const done = (extra: string) =>
    deps.log(`${head} ${extra} tokens=${sawTokens ? tokens : 'n/a'} ms=${deps.now() - started} tools=${toolNames.join(',')}`)

  for (let round = 1; round <= MAX_ROUNDS; round++) {
    const res = await deps.complete({ system, messages, tools: TOOL_DEFINITIONS })
    if (!res.ok) {
      done(`ok=false rounds=${round}`)
      return { ok: false, error: FAILED }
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
        const base = toCard(call, deps.newId, order)
        const card = base ? await finishCard(deps, session, base) : null
        if (card) cards.push(card)
        else dropped++
      }
      dropped += Math.max(0, writes.length - MAX_CARDS)
      let reply = content ?? (cards.length > 0 ? DEFAULT_CARD_REPLY : '')
      if (dropped > 0) {
        const note = `Không chuẩn bị được ${dropped} thay đổi (couldn't prepare ${dropped}).`
        reply = reply === '' ? note : `${reply}\n\n${note}`
      }
      if (reply === '') {
        done(`ok=false rounds=${round}`)
        return { ok: false, error: FAILED }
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
    // A text answer next to read calls is not final: the model continues with the results.
  }

  done(`ok=true rounds=${MAX_ROUNDS} cards=0 capped=true`)
  return { ok: true, value: { reply: GAVE_UP, cards: [] } }
}
