import { BULK_LIMIT, parseBulkChange, parseBulkIds } from '@/lib/crm/bulk'

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`

describe('parseBulkIds', () => {
  it('keeps uuids once each', () => expect(parseBulkIds([id(1), id(2), id(1)])).toEqual({ ok: true, value: [id(1), id(2)] }))
  it.each([[[]], ['x'], [null], [[id(1), 'x']], [[id(1), 5]]])('refuses %p', (x) => expect(parseBulkIds(x).ok).toBe(false))
  it('stops at the limit', () => {
    const many = Array.from({ length: BULK_LIMIT + 1 }, (_, i) => id(i))
    expect(parseBulkIds(many).ok).toBe(false)
    expect(parseBulkIds(many.slice(1)).ok).toBe(true)
  })
})

describe('parseBulkChange', () => {
  it('takes an owner, or nobody', () => {
    expect(parseBulkChange('owner_id', id(1))).toEqual({ ok: true, value: { owner_id: id(1) } })
    expect(parseBulkChange('owner_id', '')).toEqual({ ok: true, value: { owner_id: null } })
  })
  it('takes a known source and service', () => {
    expect(parseBulkChange('source', 'tiktok')).toEqual({ ok: true, value: { source: 'tiktok' } })
    expect(parseBulkChange('service', 'tax')).toEqual({ ok: true, value: { service: 'tax' } })
  })
  it.each([['stage', 'signed'], ['notes', 'x'], ['source', 'chatbotx'], ['source', ''], ['service', 'x'], ['owner_id', 'x'], ['owner_id', null]])('refuses %s = %p', (f, v) =>
    expect(parseBulkChange(f, v).ok).toBe(false))
})
