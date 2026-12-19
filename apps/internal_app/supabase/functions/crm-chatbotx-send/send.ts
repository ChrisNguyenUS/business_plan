// Pure parts of crm-chatbotx-send plus the one ChatbotX POST. Never logs the token, text or ids.

export const MAX_TEXT = 2000
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export interface SendInput {
  prospectId: string
  conversationId: string
  text: string
}

export function parseInput(raw: unknown): SendInput | null {
  if (typeof raw !== 'object' || raw === null) return null
  const r = raw as Record<string, unknown>
  if (typeof r.prospect_id !== 'string' || !UUID.test(r.prospect_id)) return null
  if (typeof r.conversation_id !== 'string') return null
  const conversationId = r.conversation_id.trim()
  if (conversationId === '' || conversationId.length > 200) return null
  if (typeof r.text !== 'string') return null
  const text = r.text.replaceAll('\u0000', '').trim()
  if (text === '' || Array.from(text).length > MAX_TEXT) return null
  return { prospectId: r.prospect_id, conversationId, text }
}

export type SendFailure = { status: 409 | 422 | 502; error: 'window_closed' | 'rejected' | 'unavailable' }

/** ChatbotX HTTP status (0 = network error / timeout) -> our response. null = success (201/200). */
export function mapStatus(status: number): SendFailure | null {
  if (status === 200 || status === 201) return null
  if (status === 409) return { status: 409, error: 'window_closed' }
  if (status >= 400 && status < 500) return { status: 422, error: 'rejected' }
  return { status: 502, error: 'unavailable' }
}

export interface SentMessage {
  id: string
  createdAt: string
}

export type PostResult = { ok: true; message: SentMessage } | { ok: false; failure: SendFailure }

const BASE = 'https://chat.mannaos.com/api'

/** One POST, retried once on 5xx / network error (never on 4xx). */
export async function postMessage(
  cfg: { token: string; workspaceId: string; baseUrl?: string; fetchImpl?: typeof fetch },
  conversationId: string,
  text: string,
): Promise<PostResult> {
  const doFetch = cfg.fetchImpl ?? fetch
  const url = `${cfg.baseUrl ?? BASE}/v1/conversations/${encodeURIComponent(conversationId)}/messages`
  let status = 0
  for (let attempt = 1; attempt <= 2; attempt++) {
    let res: Response | null = null
    try {
      res = await doFetch(url, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${cfg.token}`,
          'x-workspace-id': cfg.workspaceId,
          'content-type': 'application/json',
          Accept: 'application/json',
        },
        body: JSON.stringify({ text }),
        signal: AbortSignal.timeout(15_000),
      })
    } catch {
      res = null
    }
    status = res?.status ?? 0
    if (res && (status === 200 || status === 201)) {
      try {
        const j = (await res.json()) as Record<string, unknown>
        const d = (typeof j.data === 'object' && j.data !== null ? j.data : j) as Record<string, unknown>
        const id = d.id
        if (id === undefined || id === null || String(id) === '') break
        const t = new Date(String(d.createdAt ?? ''))
        // Sent for sure; fall back to "now" if the stored time is unreadable.
        return { ok: true, message: { id: String(id), createdAt: (Number.isNaN(t.getTime()) ? new Date() : t).toISOString() } }
      } catch {
        break // 2xx but unreadable body: report unavailable, do not resend
      }
    }
    if (res && status >= 400 && status < 500) break
  }
  return { ok: false, failure: mapStatus(status) ?? { status: 502, error: 'unavailable' } }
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
