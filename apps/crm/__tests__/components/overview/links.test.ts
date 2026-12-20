// apps/crm/__tests__/components/overview/links.test.ts
import { listHref } from '@/components/overview/links'

describe('listHref', () => {
  it('writes owner=all when the card counted the whole team, so sales users do not land on their own list', () => {
    expect(listHref({ owner: null, follow: 'cold' })).toBe('/prospects?owner=all&follow=cold')
    expect(listHref({ stage: 'hot' })).toBe('/prospects?stage=hot&owner=all')
  })
  it('keeps a picked owner', () => {
    expect(listHref({ owner: 'none' })).toBe('/prospects?owner=none')
    expect(listHref({ owner: 'me', stage: 'hot' })).toBe('/prospects?owner=me&stage=hot')
  })
})
