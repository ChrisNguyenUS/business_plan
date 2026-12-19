// apps/crm/__tests__/lib/crm/stages.test.ts
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { CHANNELS, FOLLOW_UP_STATUSES, LOST_REASONS, OPEN_STAGES, OUTCOMES, SOURCES, STAGES, TIMEZONES, TOPICS, isStage } from '@/lib/crm/stages'
import { vi } from '@/i18n/vi'

const sql = readFileSync(join(__dirname, '../../../../internal_app/supabase/migrations/038_crm_core.sql'), 'utf8')
const sql041 = readFileSync(join(__dirname, '../../../../internal_app/supabase/migrations/041_crm_activity.sql'), 'utf8')
const sql040 = readFileSync(join(__dirname, '../../../../internal_app/supabase/migrations/040_crm_followup_owner.sql'), 'utf8')
const sql052 = readFileSync(join(__dirname, '../../../../internal_app/supabase/migrations/052_crm_lost_reason_other_service.sql'), 'utf8')
const sql044 = readFileSync(join(__dirname, '../../../../internal_app/supabase/migrations/044_crm_source_chris_fb.sql'), 'utf8')

function quotedList(re: RegExp, text = sql): string[] {
  const m = re.exec(text)
  if (!m) throw new Error(`not found in migration: ${re}`)
  return m[1].split(',').map((s) => s.trim().replace(/^'|'$/g, ''))
}

describe('CRM keys match migration 038', () => {
  it('stages', () => expect(quotedList(/crm_prospects_stage_known CHECK \(stage IN \(([^)]*)\)\)/)).toEqual([...STAGES]))
  it('channels', () => expect(quotedList(/channel\s+text NOT NULL CHECK \(channel IN \(([^)]*)\)\)/)).toEqual([...CHANNELS]))
  it('topics', () => expect(quotedList(/topics <@ ARRAY\[([^\]]*)\]::text\[\]/)).toEqual([...TOPICS]))
  it('lost reasons (052, widened from 038)', () => expect(quotedList(/lost_reason IN \(([^)]*)\)/, sql052)).toEqual([...LOST_REASONS]))
  it('sources (044, widened from 038)', () => expect(quotedList(/source IN \(([^)]*)\)/, sql044)).toEqual([...SOURCES]))
  it('outcomes (040, widened in 041)', () => {
    expect(quotedList(/crm_interactions_outcome_known CHECK \(outcome IN \(([^)]*)\)\)/, sql041)).toEqual([...OUTCOMES])
    expect(OUTCOMES.slice(0, 3)).toEqual(quotedList(/crm_interactions_outcome_known CHECK \(outcome IN \(([^)]*)\)\)/, sql040))
  })
  it('follow-up statuses (041)', () => expect(quotedList(/crm_follow_ups_status_known CHECK \(status IN \(([^)]*)\)\)/, sql041)).toEqual([...FOLLOW_UP_STATUSES]))
  it('time zones (041)', () => expect(quotedList(/profiles_timezone_known CHECK \(timezone IN \(([^)]*)\)\)/, sql041)).toEqual([...TIMEZONES]))
})

describe('stages', () => {
  it('open stages are all but signed and lost', () => {
    expect([...OPEN_STAGES]).toEqual(['new', 'consulting', 'hot', 'appointment', 'deciding'])
  })
  it('every key has a Vietnamese label', () => {
    for (const s of STAGES) expect(vi.stage[s]).toBeTruthy()
    for (const c of CHANNELS) expect(vi.channel[c]).toBeTruthy()
    for (const t of TOPICS) expect(vi.topic[t]).toBeTruthy()
    for (const r of LOST_REASONS) expect(vi.lostReason[r]).toBeTruthy()
    for (const s of SOURCES) expect(vi.source[s]).toBeTruthy()
    for (const o of OUTCOMES) expect(vi.outcome[o]).toBeTruthy()
    for (const z of TIMEZONES) expect(vi.timezone[z]).toBeTruthy()
  })
  it('isStage rejects unknown values', () => {
    expect(isStage('hot')).toBe(true)
    expect(isStage('HOT')).toBe(false)
    expect(isStage(null)).toBe(false)
  })
})
