// apps/crm/src/lib/push/tap.ts
// sw.js asks every open window whether it shows the page of a tapped notification.

/** Sent on `window` when the tap was about a message: DetailTabs opens its Tin nhắn tab. */
export const SHOW_CHAT_EVENT = 'crm-show-chat'

/** null = not the page on screen now, or not a question from sw.js. */
export function tappedHere(data: unknown, pathname: string): { chat: boolean } | null {
  const { type, path } = (data ?? {}) as { type?: unknown; path?: unknown }
  if (type !== 'crm-open' || typeof path !== 'string') return null
  const [page, query = ''] = path.split('?')
  return page === pathname ? { chat: new URLSearchParams(query).get('do') === 'chat' } : null
}
