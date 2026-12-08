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
