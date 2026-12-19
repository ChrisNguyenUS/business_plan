// Tiny ChatbotX public API client (read-only). Paths and params follow the saved OpenAPI spec.
// Never logs bodies or the token; error messages carry only the HTTP status.

export class TransientError extends Error {}
export class PermanentError extends Error {}
/** HTTP 404: the thing does not exist (a message the channel rejected is deleted). */
export class NotFoundError extends PermanentError {}

export interface CbxContact {
  id: string
  fullName: string | null
  firstName: string | null
  lastName: string | null
  phoneNumber: string | null
  email: string | null
}
export interface CbxContactInbox {
  channel: string
  inbox?: { name?: string } | null
}
export interface CbxConversation {
  id: string
  contactId: string
  updatedAt: string
  lastActivityAt?: string | null
  kind: string
  contact: CbxContact | null
  contactInboxes: CbxContactInbox[]
}
export interface CbxAttachment {
  fileType: string
  url: string | null
  fallbackUrl: string | null
}
export interface CbxMessage {
  id: string
  createdAt: string
  text: string | null
  contentType: string
  messageType: string
  senderType: string
  senderId: unknown
  deletedAt: string | null
  type: string
  attachments?: CbxAttachment[]
}
export interface Page<T> {
  data: T[]
  nextCursor: string | null
}

export interface ClientConfig {
  token: string
  workspaceId: string
  baseUrl?: string
  fetchImpl?: typeof fetch
  sleep?: (ms: number) => Promise<void>
}

export interface ChatbotxClient {
  listConversations(a: { from: string; to: string; cursor?: string | null }): Promise<Page<CbxConversation>>
  listMessages(conversationId: string, cursor?: string | null): Promise<Page<CbxMessage>>
  getContact(id: string): Promise<CbxContact>
  /** One message; null when ChatbotX answers 404 (the message no longer exists). createdAt = ISO time of the message. */
  getMessage(conversationId: string, messageId: string, createdAt: string): Promise<CbxMessage | null>
}

const DEFAULT_BASE = 'https://chat.mannaos.com/api'
const MAX_ATTEMPTS = 4 // first try + 3 retries

export function createClient(cfg: ClientConfig): ChatbotxClient {
  const base = cfg.baseUrl ?? DEFAULT_BASE
  const doFetch = cfg.fetchImpl ?? fetch
  const sleep = cfg.sleep ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)))

  async function get<T>(path: string, params: Record<string, string | number | null | undefined> = {}): Promise<T> {
    const url = new URL(base + path)
    for (const [k, v] of Object.entries(params)) {
      if (v !== undefined && v !== null) url.searchParams.set(k, String(v))
    }
    for (let attempt = 1; ; attempt++) {
      let res: Response | null = null
      try {
        res = await doFetch(url, {
          headers: { Authorization: `Bearer ${cfg.token}`, 'x-workspace-id': cfg.workspaceId, Accept: 'application/json' },
          signal: AbortSignal.timeout(15_000),
        })
      } catch {
        res = null // network error: treat like a 5xx
      }
      if (res && res.ok) {
        try {
          return (await res.json()) as T
        } catch {
          throw new TransientError('chatbotx bad json')
        }
      }
      const status = res?.status ?? 0
      if (res && status >= 400 && status < 500 && status !== 429) {
        throw status === 404 ? new NotFoundError('chatbotx 404') : new PermanentError(`chatbotx ${status}`)
      }
      if (attempt >= MAX_ATTEMPTS) throw new TransientError(`chatbotx ${status || 'network'}`)
      await sleep(500 * 2 ** (attempt - 1))
    }
  }

  return {
    // dateField=updated needs from+to (max 92 days). resolution=all keeps archived ones.
    listConversations: ({ from, to, cursor }) =>
      get<Page<CbxConversation>>('/v1/conversations', {
        dateField: 'updated',
        kind: 'direct',
        resolution: 'all',
        from,
        to,
        perPage: 100,
        cursor,
      }),
    // Newest first; nextCursor walks to older messages. Max perPage is 50.
    listMessages: (conversationId, cursor) =>
      get<Page<CbxMessage>>(`/v1/conversations/${encodeURIComponent(conversationId)}/messages`, { perPage: 50, cursor }),
    getContact: (id) => get<CbxContact>(`/v1/contacts/${encodeURIComponent(`id:${id}`)}`),
    getMessage: async (conversationId, messageId, createdAt) => {
      try {
        return await get<CbxMessage>(
          `/v1/conversations/${encodeURIComponent(conversationId)}/messages/${encodeURIComponent(messageId)}`,
          { createdAt },
        )
      } catch (e) {
        if (e instanceof NotFoundError) return null
        throw e
      }
    },
  }
}
