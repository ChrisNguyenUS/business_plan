import { BULK_LIMIT, parseIds } from '@/lib/bulk/ids'

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`

it('keeps uuids in order and drops duplicates', () => {
  expect(parseIds([id(2), id(1), id(2)])).toEqual({ ok: true, value: [id(2), id(1)] })
})

it('refuses anything that is not a list of uuids', () => {
  for (const bad of [null, 'x', id(1), [id(1), 'nope'], [1]]) {
    expect(parseIds(bad)).toEqual({ ok: false, error: 'Unknown rows.' })
  }
})

it('refuses an empty list and one over the limit', () => {
  expect(parseIds([])).toEqual({ ok: false, error: 'Select at least one row.' })
  const many = Array.from({ length: BULK_LIMIT + 1 }, (_, i) => id(i))
  expect(parseIds(many)).toEqual({ ok: false, error: `Select at most ${BULK_LIMIT} rows at a time.` })
  expect(parseIds(many.slice(1)).ok).toBe(true)
})
