// apps/crm/__tests__/lib/crm/fixtures.ts
import type { Prospect } from '@/lib/crm/types'

export const NOW = new Date('2026-12-15T16:00:00Z')
export const ME = '11111111-1111-4111-8111-111111111111'
export const OTHER = '22222222-2222-4222-8222-222222222222'
export const daysAgo = (n: number) => new Date(NOW.getTime() - n * 86_400_000).toISOString()

let seq = 0
export function prospect(over: Partial<Prospect> = {}): Prospect {
  seq += 1
  return {
    id: `00000000-0000-4000-8000-${String(seq).padStart(12, '0')}`,
    full_name: `Khách ${seq}`, phone: null, email: null, facebook_name: null, facebook_url: null,
    birth_year: null, city: null, state_region: null, residence: null, has_spouse: false, children_ages: [], children: [],
    source: null, source_detail: null, service: 'eb3', owner_id: ME, notes: null,
    stage: 'consulting', appointment_at: null, lost_reason: null, lost_note: null,
    next_follow_up_on: null, last_contacted_at: daysAgo(1), last_called_at: daysAgo(1), last_attempt_at: daysAgo(1),
    last_inbound_at: null, stage_changed_at: daysAgo(10),
    converted_client_id: null, converted_eb3_case_id: null, created_at: daysAgo(30),
    ...over,
  }
}
