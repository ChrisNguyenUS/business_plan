import { describeOutcome, runEach } from '@/lib/bulk/run'

it('runs every row in order and skips the ones that fail, with their reason', async () => {
  const seen: string[] = []
  const outcome = await runEach(['a', 'b', 'c', 'd', 'e'], async (id) => {
    seen.push(id)
    if (id === 'b') return { ok: false, error: 'blocked' }
    if (id === 'c') throw new Error('boom')
    if (id === 'd') throw 'odd'
    return { ok: true, value: null }
  })
  expect(seen).toEqual(['a', 'b', 'c', 'd', 'e'])
  expect(outcome).toEqual({
    done: ['a', 'e'],
    skipped: [
      { id: 'b', reason: 'blocked' },
      { id: 'c', reason: 'boom' },
      { id: 'd', reason: 'Something went wrong.' },
    ],
  })
})

it('runs one row at a time', async () => {
  let running = 0
  let most = 0
  await runEach(['a', 'b', 'c'], async () => {
    running++
    most = Math.max(most, running)
    await Promise.resolve()
    running--
    return { ok: true, value: null }
  })
  expect(most).toBe(1)
})

it('says what happened in one line', () => {
  expect(describeOutcome('Deleted', { done: ['a', 'b'], skipped: [] })).toBe('Deleted 2')
  expect(describeOutcome('Deleted', { done: [], skipped: [{ id: 'a', reason: 'x' }] })).toBe('Deleted 0 · Skipped 1')
})
