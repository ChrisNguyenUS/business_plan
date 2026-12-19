import { assertEquals } from '@std/assert'
import type { CbxMessage } from './chatbotx.ts'
import {
  buildPayloads, incrementalWindow, mapChannel, mapContact, mapMessage, messageCutoff, nextBackfillWindow,
} from './map.ts'

const msg = (o: Partial<CbxMessage> = {}): CbxMessage => ({
  id: '1', createdAt: '2026-12-01T10:00:00Z', text: 'hello', contentType: 'text', messageType: 'incoming',
  senderType: 'contact', senderId: null, deletedAt: null, type: 'message', ...o,
})

Deno.test('mapChannel sanitises, trims and falls back', () => {
  assertEquals(mapChannel('Messenger'), 'messenger')
  assertEquals(mapChannel('zalo-personal 2'), 'zalo_personal__')
  assertEquals(mapChannel('a'.repeat(60)).length, 40)
  assertEquals(mapChannel(''), 'unknown')
  assertEquals(mapChannel(undefined), 'unknown')
})

Deno.test('mapMessage direction and sender', () => {
  assertEquals(mapMessage(msg())?.direction, 'in')
  const out = mapMessage(msg({ messageType: 'outgoing', senderType: 'user', senderId: 42 }))
  assertEquals(out?.direction, 'out')
  assertEquals(out?.sender_external_id, '42')
  assertEquals(out?.sent_at, '2026-12-01T10:00:00.000Z')
  assertEquals(mapMessage(msg())?.sender_external_id, null)
})

Deno.test('mapMessage skip rules', () => {
  assertEquals(mapMessage(msg({ type: 'comment' })), null)
  assertEquals(mapMessage(msg({ messageType: 'activity' })), null)
  assertEquals(mapMessage(msg({ deletedAt: '2026-12-02T00:00:00Z' })), null)
  assertEquals(mapMessage(msg({ senderType: 'robot' })), null)
})

Deno.test('mapMessage labels attachments and keeps {type,url} only', () => {
  const m = mapMessage(msg({
    text: 'xem nhé',
    attachments: [{ fileType: 'image', url: 'https://x/a.jpg', fallbackUrl: null }, { fileType: 'file', url: 'https://x/old.pdf', fallbackUrl: 'https://x/b.pdf' }],
  }))
  assertEquals(m?.body, '[ảnh] [tệp] xem nhé')
  assertEquals(m?.attachments, [{ type: 'image', url: 'https://x/a.jpg' }, { type: 'file', url: 'https://x/b.pdf' }])
  assertEquals(mapMessage(msg({ text: null, attachments: [{ fileType: 'video', url: 'u', fallbackUrl: null }] }))?.body, '[video]')
  assertEquals(mapMessage(msg({ text: null, attachments: [{ fileType: 'audio', url: 'u', fallbackUrl: null }] }))?.body, '[âm thanh]')
})

Deno.test('mapMessage non-text content and empty body get a label', () => {
  assertEquals(mapMessage(msg({ text: null, contentType: 'location' }))?.body, '[tin nhắn]')
  assertEquals(mapMessage(msg({ text: '   ' }))?.body, '[tin nhắn]')
})

Deno.test('mapMessage cuts body at 5000 and never sets sent_by', () => {
  const m = mapMessage(msg({ text: 'x'.repeat(6000) }))!
  assertEquals(m.body.length, 5000)
  assertEquals('sent_by' in m, false)
})

Deno.test('buildPayloads chunks of at most 500', () => {
  const messages = Array.from({ length: 1001 }, (_, i) => mapMessage(msg({ id: String(i) }))!)
  const c = { external_id: 'c', name: '', phone: '', email: '', page_name: '' }
  const p = buildPayloads(c, { external_id: 'v', channel: 'messenger' }, messages)
  assertEquals(p.map((x) => x.messages.length), [500, 500, 1])
  assertEquals(buildPayloads(c, { external_id: 'v', channel: 'm' }, []).length, 0)
})

const now = new Date('2026-12-18T12:00:00Z')

Deno.test('incrementalWindow: null on first run, else last_synced_at - 10 min .. now', () => {
  assertEquals(incrementalWindow({ last_synced_at: null, backfill_before: null, backfill_done: false }, now), null)
  const w = incrementalWindow({ last_synced_at: '2026-12-18T11:55:00Z', backfill_before: null, backfill_done: true }, now)!
  assertEquals(w.from.toISOString(), '2026-12-18T11:45:00.000Z')
  assertEquals(w.to, now)
  assertEquals(messageCutoff(w).toISOString(), '2026-12-18T11:35:00.000Z')
})

Deno.test('nextBackfillWindow: first run, continuing, done', () => {
  const first = nextBackfillWindow({ last_synced_at: null, backfill_before: null, backfill_done: false }, now)!
  assertEquals(first.to, now)
  assertEquals(first.to.getTime() - first.from.getTime(), 92 * 86400_000)
  const next = nextBackfillWindow({ last_synced_at: 'x', backfill_before: '2026-09-17T12:00:00Z', backfill_done: false }, now)!
  assertEquals(next.to.toISOString(), '2026-09-17T12:00:00.000Z')
  assertEquals(next.from.toISOString(), '2026-06-17T12:00:00.000Z')
  assertEquals(nextBackfillWindow({ last_synced_at: 'x', backfill_before: null, backfill_done: true }, now), null)
})

Deno.test('mapMessage strips NUL, cuts by code points, skips bad dates', () => {
  assertEquals(mapMessage(msg({ text: 'a\u0000b' }))?.body, 'ab')
  const emoji = mapMessage(msg({ text: '😀'.repeat(6000) }))!
  assertEquals(Array.from(emoji.body).length, 5000)
  assertEquals(mapMessage(msg({ createdAt: 'nope' })), null)
})

Deno.test('mapContact strips NUL', () => {
  const c = mapContact({ id: '1', fullName: 'A\u0000B', firstName: null, lastName: null, phoneNumber: '1\u00002', email: null }, { id: '1', contactId: '9', updatedAt: '', kind: 'direct', contact: null, contactInboxes: [{ channel: 'x', inbox: { name: 'P\u0000' } }] })
  assertEquals([c.name, c.phone, c.page_name], ['AB', '12', 'P'])
})
