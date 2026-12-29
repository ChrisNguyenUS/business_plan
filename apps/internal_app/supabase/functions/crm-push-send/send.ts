// Turns claimed queue rows into notifications and records what happened. All I/O is injected.
// The lock screen is public: only the customer's name, never message text, phone or notes.
import type { Device, PushResult } from './webpush.ts'

export interface Claimed {
  id: string
  user_id: string
  kind: 'chat' | 'follow_up' | 'appointment' | 'test'
  prospect_id: string | null
  full_name: string | null
  event_at: string
  timezone: string
  devices: Device[] | null
}
export interface Notice {
  ids: string[]
  devices: Device[]
  ttl: number
  payload: { title: string; body: string; url: string; tag: string }
}

/** More than this many at once for one person become one notification. */
export const GROUP_ABOVE = 3
const HOUR = 3600
const MAX_NAME = 80

const nameOf = (r: Claimed) => {
  const n = (r.full_name ?? '').trim() || 'Khách'
  return n.length > MAX_NAME ? `${n.slice(0, MAX_NAME - 1)}…` : n
}
const timeOf = (r: Claimed) =>
  new Intl.DateTimeFormat('en-GB', { timeZone: r.timezone, hour: '2-digit', minute: '2-digit' }).format(new Date(r.event_at))

function single(r: Claimed): Notice {
  const base = { ids: [r.id], devices: r.devices ?? [] }
  const page = `/prospects/${r.prospect_id}`
  const tag = `prospect-${r.prospect_id}`
  switch (r.kind) {
    case 'chat':
      return { ...base, ttl: HOUR, payload: { title: 'Khách nhắn tin', body: `${nameOf(r)} đang chờ trả lời`, url: `${page}?do=chat`, tag } }
    case 'follow_up':
      return { ...base, ttl: HOUR, payload: { title: 'Tới giờ follow-up', body: nameOf(r), url: page, tag } }
    case 'appointment':
      return { ...base, ttl: HOUR / 2, payload: { title: 'Sắp tới giờ hẹn', body: `${nameOf(r)} · ${timeOf(r)}`, url: page, tag } }
    case 'test':
      return { ...base, ttl: HOUR, payload: { title: 'Manna CRM', body: 'Thông báo đã hoạt động', url: '/today', tag: 'test' } }
  }
}

export function buildNotices(rows: Claimed[]): Notice[] {
  const byUser = new Map<string, Claimed[]>()
  for (const r of rows) byUser.set(r.user_id, [...(byUser.get(r.user_id) ?? []), r])
  const out: Notice[] = []
  for (const list of byUser.values()) {
    const work = list.filter((r) => r.kind !== 'test')
    out.push(...list.filter((r) => r.kind === 'test').map(single))
    if (work.length <= GROUP_ABOVE) out.push(...work.map(single))
    else out.push({
      ids: work.map((r) => r.id),
      devices: work[0].devices ?? [],
      ttl: HOUR,
      payload: { title: 'Manna CRM', body: `Có ${work.length} việc đang chờ`, url: '/today', tag: 'summary' },
    })
  }
  return out
}

export interface Io {
  push(device: Device, payload: string, ttl: number): Promise<PushResult>
  finish(ids: string[], result: 'sent' | 'failed' | 'retry', error: string | null): Promise<void>
  forget(endpoint: string): Promise<void>
}

/** One device that got it is enough: the person was told. */
export async function deliver(rows: Claimed[], io: Io): Promise<{ sent: number; retry: number; failed: number; forgotten: number }> {
  const count = { sent: 0, retry: 0, failed: 0, forgotten: 0 }
  await Promise.all(buildNotices(rows).map(async (n) => {
    const body = JSON.stringify(n.payload)
    const results = await Promise.all(n.devices.map(async (d) => ({ d, r: await io.push(d, body, n.ttl) })))
    for (const { d, r } of results) {
      if (r.outcome !== 'gone') continue
      count.forgotten++
      await io.forget(d.endpoint)
    }
    const outcome = results.some((x) => x.r.outcome === 'ok') ? 'sent' : results.some((x) => x.r.outcome === 'retry') ? 'retry' : 'failed'
    count[outcome]++
    const error = outcome === 'sent' ? null : results.map((x) => x.r.code).join(', ').slice(0, 200) || 'no device'
    await io.finish(n.ids, outcome, error)
  }))
  return count
}
