import 'server-only'
import type { Result } from '@/lib/jobs/types'

// One call to OpenRouter chat completions asking for strict JSON. Plain fetch,
// no SDK. The model id has no default: the owner sets OPENROUTER_MODEL.

type Env = Record<string, string | undefined>

const ENDPOINT = 'https://openrouter.ai/api/v1/chat/completions'
const TIMEOUT_MS = 20_000

export interface JsonCompletion {
  data: unknown
  totalTokens: number | null
}

export function isAiConfigured(env: Env = process.env): boolean {
  return Boolean(env.OPENROUTER_API_KEY && env.OPENROUTER_MODEL)
}

function parseContent(content: unknown): unknown {
  if (typeof content !== 'string') throw new Error('empty')
  const text = content.trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '')
  return JSON.parse(text)
}

/** One POST with a timeout and one retry on a thrown error or a 5xx. */
async function post(body: string, env: Env, doFetch: typeof fetch): Promise<Result<Response>> {
  let res: Response | null = null
  for (let attempt = 0; attempt < 2; attempt++) {
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), TIMEOUT_MS)
    try {
      res = await doFetch(ENDPOINT, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${env.OPENROUTER_API_KEY}`,
          'Content-Type': 'application/json',
          'X-Title': 'Internal CRM',
        },
        body,
        signal: controller.signal,
      })
    } catch {
      res = null
    } finally {
      clearTimeout(timer)
    }
    if (res && res.status < 500) break
  }
  if (!res) return { ok: false, error: 'The AI service did not answer in time.' }
  if (!res.ok) return { ok: false, error: `The AI service refused the request (${res.status}).` }
  return { ok: true, value: res }
}

export async function completeJson(opts: {
  system: string
  user: string
  /** Earlier turns of a conversation, placed between the system and the final user message. */
  history?: { role: 'user' | 'assistant'; content: string }[]
  schema: object
  env?: Env
  fetchImpl?: typeof fetch
}): Promise<Result<JsonCompletion>> {
  const env = opts.env ?? process.env
  const doFetch = opts.fetchImpl ?? fetch
  if (!isAiConfigured(env)) return { ok: false, error: 'AI is not configured.' }

  const body = JSON.stringify({
    model: env.OPENROUTER_MODEL,
    temperature: 0,
    messages: [
      { role: 'system', content: opts.system },
      ...(opts.history ?? []),
      { role: 'user', content: opts.user },
    ],
    response_format: { type: 'json_schema', json_schema: { name: 'fields', strict: true, schema: opts.schema } },
    provider: { data_collection: 'deny' },
  })

  const sent = await post(body, env, doFetch)
  if (!sent.ok) return sent
  const res = sent.value

  try {
    const json = (await res.json()) as {
      choices?: { message?: { content?: unknown } }[]
      usage?: { total_tokens?: number }
    }
    return {
      ok: true,
      value: {
        data: parseContent(json.choices?.[0]?.message?.content),
        totalTokens: json.usage?.total_tokens ?? null,
      },
    }
  } catch {
    return { ok: false, error: 'The AI answer was not valid JSON.' }
  }
}

// ---- Tool calling (the global assistant) ----

export interface ToolDefinition {
  type: 'function'
  function: { name: string; description: string; parameters: object }
}

export interface ToolCall {
  id: string
  name: string
  arguments: unknown
}

/** OpenAI-style conversation turns, including the model's own tool calls and our tool results. */
export type ToolChatMessage =
  | { role: 'user'; content: string }
  | { role: 'assistant'; content: string | null; tool_calls?: { id: string; type: 'function'; function: { name: string; arguments: string } }[] }
  | { role: 'tool'; tool_call_id: string; content: string }

export interface ToolCompletion {
  content: string | null
  toolCalls: ToolCall[]
  totalTokens: number | null
}

function parseToolCalls(raw: unknown): ToolCall[] {
  if (!Array.isArray(raw)) return []
  const out: ToolCall[] = []
  for (const item of raw) {
    const call = item as { id?: unknown; function?: { name?: unknown; arguments?: unknown } } | null
    const name = call?.function?.name
    const args = call?.function?.arguments
    if (typeof call?.id !== 'string' || call.id === '' || typeof name !== 'string' || name === '' || typeof args !== 'string') continue
    try {
      out.push({ id: call.id, name, arguments: JSON.parse(args) })
    } catch {
      // A call with unreadable arguments is dropped.
    }
  }
  return out
}

export async function completeWithTools(opts: {
  system: string
  messages: ToolChatMessage[]
  tools: ToolDefinition[]
  env?: Env
  fetchImpl?: typeof fetch
}): Promise<Result<ToolCompletion>> {
  const env = opts.env ?? process.env
  if (!isAiConfigured(env)) return { ok: false, error: 'AI is not configured.' }

  const body = JSON.stringify({
    model: env.OPENROUTER_MODEL,
    temperature: 0,
    messages: [{ role: 'system', content: opts.system }, ...opts.messages],
    tools: opts.tools,
    tool_choice: 'auto',
    provider: { data_collection: 'deny' },
  })
  const sent = await post(body, env, opts.fetchImpl ?? fetch)
  if (!sent.ok) return sent

  try {
    const json = (await sent.value.json()) as {
      choices?: { message?: { content?: unknown; tool_calls?: unknown } }[]
      usage?: { total_tokens?: number }
    }
    const message = json.choices?.[0]?.message
    const content = typeof message?.content === 'string' && message.content.trim() !== '' ? message.content : null
    const toolCalls = parseToolCalls(message?.tool_calls)
    if (content === null && toolCalls.length === 0) return { ok: false, error: 'The AI answer was empty.' }
    return { ok: true, value: { content, toolCalls, totalTokens: json.usage?.total_tokens ?? null } }
  } catch {
    return { ok: false, error: 'The AI answer could not be read.' }
  }
}
