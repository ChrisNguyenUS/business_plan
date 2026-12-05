import { RECENT_KEY, pushRecent, readRecent, type RecentItem } from '@/lib/search/recent'

const id = (n: number) => `${String(n).padStart(8, '0')}-1111-4111-8111-111111111111`
const item = (n: number): RecentItem => ({ kind: 'client', id: id(n), label: `Client ${n}` })

function memory(initial?: string) {
  const data = new Map<string, string>(initial === undefined ? [] : [[RECENT_KEY, initial]])
  return { getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => void data.set(k, v) }
}

it('keeps the five newest, most recent first, without duplicates', () => {
  const store = memory()
  for (const n of [1, 2, 3, 4, 5, 6]) pushRecent(store, item(n))
  pushRecent(store, item(4))
  expect(readRecent(store).map((r) => r.label)).toEqual(['Client 4', 'Client 6', 'Client 5', 'Client 3', 'Client 2'])
})

it('treats broken or foreign data as empty', () => {
  expect(readRecent(memory('{not json'))).toEqual([])
  expect(readRecent(memory('{"a":1}'))).toEqual([])
  expect(readRecent(memory(JSON.stringify([{ kind: 'job', id: id(1), label: 'x' }, { kind: 'client', id: 'nope', label: 'y' }, item(2)])))).toEqual([item(2)])
})

it('still works when the browser refuses to store', () => {
  const store = { getItem: () => null, setItem: () => { throw new Error('quota') } }
  expect(pushRecent(store, item(1))).toEqual([item(1)])
})
