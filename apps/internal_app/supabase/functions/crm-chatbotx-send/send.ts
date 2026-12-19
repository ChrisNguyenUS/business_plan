// Pure parts of crm-chatbotx-send plus the one ChatbotX POST. Never logs the token, text or ids.

// ChatbotX caps text at 1000 UTF-16 units (zod .trim().min(1).max(1000)).
export const MAX_TEXT = 1000
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export interface SendInput {
  prospectId: string
  conversationId: string
  text: string
  key: string
}

export function parseInput(raw: unknown): SendInput | null {
  if (typeof raw !== 'object' || raw === null) return null
  const r = raw as Record<string, unknown>
  if (typeof r.prospect_id !== 'string' || !UUID.test(r.prospect_id)) return null
  if (typeof r.conversation_id !== 'string') return null
  const conversationId = r.conversation_id.trim()
  if (!/^\d{1,30}$/.test(conversationId)) return null
  if (typeof r.idempotency_key !== 'string' || !UUID.test(r.idempotency_key)) return null
  if (typeof r.text !== 'string') return null
  const text = r.text.replaceAll('\u0000', '').trim()
  if (text === '' || text.length > MAX_TEXT) return null
  return { prospectId: r.prospect_id, conversationId, text, key: r.idempotency_key }
}

export type SendFailure = { status: 409 | 422 | 502; error: 'window_closed' | 'in_progress' | 'rejected' | 'unavailable' }

/**
 * ChatbotX HTTP status (0 = network error / timeout) + its error body `code` -> our response.
 * null = success (200/201). 401/403/429 are our/their capacity problems, not the customer's: unavailable.
 */
export function mapStatus(status: number, code: string | null = null): SendFailure | null {
  if (status === 200 || status === 201) return null
  if (status === 409) {
    if (code === 'messagingWindowClosed') return { status: 409, error: 'window_closed' }
    if (code === 'idempotencyKeyConflict') return { status: 409, error: 'in_progress' }
    return { status: 502, error: 'unavailable' }
  }
  if (status === 401 || status === 403 || status === 429) return { status: 502, error: 'unavailable' }
  if (status >= 400 && status < 500) return { status: 422, error: 'rejected' }
  return { status: 502, error: 'unavailable' }
}

export interface SentMessage {
  id: string
  createdAt: string
}

/** `message` is null when ChatbotX accepted the send but the answer had no readable id. */
export type PostResult = { ok: true; message: SentMessage | null } | { ok: false; failure: SendFailure; upstream: { status: number; code: string | null } }

const BASE = 'https://chat.mannaos.com/api'

/** One POST, retried once on 5xx / network error (never on 4xx); the Idempotency-Key goes on both attempts. */
export async function postMessage(
  cfg: { token: string; workspaceId: string; baseUrl?: string; fetchImpl?: typeof fetch },
  conversationId: string,
  text: string,
  key: string,
): Promise<PostResult> {
  const doFetch = cfg.fetchImpl ?? fetch
  const url = `${cfg.baseUrl ?? BASE}/v1/conversations/${encodeURIComponent(conversationId)}/messages`
  let status = 0
  let code: string | null = null
  for (let attempt = 1; attempt <= 2; attempt++) {
    let res: Response | null = null
    try {
      res = await doFetch(url, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${cfg.token}`,
          'x-workspace-id': cfg.workspaceId,
          'content-type': 'application/json',
          'Idempotency-Key': key,
          Accept: 'application/json',
        },
        body: JSON.stringify({ text }),
        signal: AbortSignal.timeout(15_000),
      })
    } catch {
      res = null
    }
    status = res?.status ?? 0
    code = null
    if (res && (status === 200 || status === 201)) {
      try {
        const j = (await res.json()) as Record<string, unknown>
        const d = (typeof j.data === 'object' && j.data !== null ? j.data : j) as Record<string, unknown>
        const id = d.id
        if (id === undefined || id === null || String(id) === '') return { ok: true, message: null }
        const t = new Date(String(d.createdAt ?? ''))
        // Sent for sure; fall back to "now" if the stored time is unreadable. A wrong createdAt
        // cannot cause a false 'failed' mark later: the sync check confirms absence by listing the conversation.
        return { ok: true, message: { id: String(id), createdAt: (Number.isNaN(t.getTime()) ? new Date() : t).toISOString() } }
      } catch {
        return { ok: true, message: null } // 2xx but unreadable body: it was sent, never resend
      }
    }
    if (res) {
      try {
        const j = (await res.json()) as Record<string, unknown>
        if (typeof j.code === 'string') code = j.code.slice(0, 60)
      } catch { /* no body */ }
    }
    if (res && status >= 400 && status < 500) break
  }
  return { ok: false, failure: mapStatus(status, code) ?? { status: 502, error: 'unavailable' }, upstream: { status, code } }
}

export function buildIngest(a: { contactExternalId: string; conversationId: string; channel: string; userId: string; text: string; message: SentMessage }) {
  return {
    contact: { external_id: a.contactExternalId },
    conversation: { external_id: a.conversationId, channel: a.channel },
    messages: [
      {
        external_id: a.message.id,
        direction: 'out' as const,
        sender_type: 'user' as const,
        sent_by: a.userId,
        body: a.text,
        attachments: [] as unknown[],
        sent_at: a.message.createdAt,
      },
    ],
  }
}
