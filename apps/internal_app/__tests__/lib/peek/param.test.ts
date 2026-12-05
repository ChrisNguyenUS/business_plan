import { formatPeek, parsePeek, peekHref, recordHref } from '@/lib/peek/param'
import { normalizeQuery } from '@/lib/views/query'

const ID = '11111111-1111-4111-8111-111111111111'

it('reads each record kind with a uuid', () => {
  for (const kind of ['client', 'case', 'eb3', 'lead'] as const) {
    expect(parsePeek(`${kind}:${ID}`)).toEqual({ kind, id: ID })
  }
})

it('ignores anything else as if there were no panel', () => {
  for (const raw of [undefined, '', 'job:' + ID, 'client:nope', `client:${ID}:x`, [`client:${ID}`, `client:${ID}`], 42]) {
    expect(parsePeek(raw)).toBeNull()
  }
})

it('adds the panel to the address and keeps every filter', () => {
  const peek = { kind: 'lead' as const, id: ID }
  expect(peekHref('/leads', '?q=doe&status=hot&page=2&hidden=1', peek)).toBe(
    `/leads?q=doe&status=hot&page=2&hidden=1&peek=lead%3A${ID}`
  )
})

it('removes only the panel when it closes', () => {
  expect(peekHref('/leads', `?q=doe&page=2&peek=lead%3A${ID}&hidden=1`, null)).toBe('/leads?q=doe&page=2&hidden=1')
  expect(peekHref('/clients', `peek=client%3A${ID}`, null)).toBe('/clients')
})

it('links each kind to its full page', () => {
  expect(recordHref({ kind: 'client', id: ID })).toBe(`/clients/${ID}`)
  expect(recordHref({ kind: 'case', id: ID })).toBe(`/cases/${ID}`)
  expect(recordHref({ kind: 'eb3', id: ID })).toBe(`/eb3/${ID}`)
  expect(recordHref({ kind: 'lead', id: ID })).toBe(`/leads/${ID}`)
  expect(formatPeek({ kind: 'eb3', id: ID })).toBe(`eb3:${ID}`)
})

it('never lets the panel into a saved view', () => {
  expect(normalizeQuery('clients', { q: 'doe', peek: `client:${ID}` })).toBe('q=doe')
})
