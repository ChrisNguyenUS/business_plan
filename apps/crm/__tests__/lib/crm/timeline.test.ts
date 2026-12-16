import { compareTimeline } from '@/lib/crm/timeline'

const row = (id: string, at: string, created_at: string, kind: 'talk' | 'stage' = 'talk') => ({ id, at, created_at, kind })
const sort = (rows: ReturnType<typeof row>[]) => [...rows].sort(compareTimeline).map((r) => r.id)

describe('compareTimeline', () => {
  it('orders newest first', () => {
    expect(sort([row('a', '2026-12-15T10:00:00Z', '2026-12-15T10:00:00Z'), row('b', '2026-12-15T11:00:00Z', '2026-12-15T11:00:00Z')])).toEqual(['b', 'a'])
  })
  it('treats rows within the same minute as a tie and orders them by created_at desc', () => {
    // talk identical created_at (one transaction): stage change sits directly above its conversation
    const talk = row('talk', '2026-12-15T10:00:00Z', '2026-12-15T10:00:41Z')
    const stage = row('stage', '2026-12-15T10:00:41Z', '2026-12-15T10:00:41Z', 'stage')
    expect(sort([talk, stage])).toEqual(['stage', 'talk'])
    expect(sort([stage, talk])).toEqual(['stage', 'talk'])
  })
  it('breaks same-minute ties by created_at desc', () => {
    const early = row('early', '2026-12-15T10:00:00Z', '2026-12-15T10:05:00Z')
    const late = row('late', '2026-12-15T10:00:00Z', '2026-12-15T10:06:00Z')
    expect(sort([early, late])).toEqual(['late', 'early'])
  })
})
