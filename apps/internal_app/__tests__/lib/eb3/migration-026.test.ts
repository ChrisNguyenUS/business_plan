import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { EB3_STAGES, US_STAGES, VN_STAGES } from '@/lib/eb3/stages'

const sql = readFileSync(join(__dirname, '../../../supabase/migrations/026_eb3_portal_slice_a.sql'), 'utf8')

function quotedList(re: RegExp): string[] {
  const match = re.exec(sql)
  if (!match) throw new Error(`not found in 026: ${re}`)
  return match[1].split(',').map((s) => s.trim().replace(/^'|'$/g, ''))
}

// perm_pending arrived in 035 (see migration-035.test.ts)
const IN_026 = EB3_STAGES.filter((s) => s !== 'perm_pending')

function fnBody(name: string): string {
  const m = new RegExp(`CREATE (?:OR REPLACE )?FUNCTION public\\.${name}\\([\\s\\S]*?\\$\\$([\\s\\S]*?)\\$\\$;`).exec(sql)
  if (!m) throw new Error(`function ${name} not found`)
  return m[1]
}

describe('migration 026 stages', () => {
  it('knows exactly the stages of stages.ts, in order', () => {
    expect(quotedList(/eb3_cases_stage_known CHECK \(stage IN \(([^)]*)\)\)/)).toEqual(IN_026)
  })

  it('ties consular and adjustment stages to their paths', () => {
    expect(quotedList(/\(stage NOT IN \(([^)]*)\) OR path = 'vn_consular'\)/)).toEqual([...VN_STAGES])
    expect(quotedList(/\(stage NOT IN \(([^)]*)\) OR path = 'us_aos'\)/)).toEqual([...US_STAGES])
  })

  it('keeps waiting_pd and the side stages out of the milestone table', () => {
    const allowed = quotedList(/CREATE TABLE public\.eb3_milestones \([\s\S]*?stage\s+text NOT NULL CHECK \(stage IN \(([^)]*)\)\)/)
    expect(allowed).toEqual(IN_026.filter((s) => !['waiting_pd', 'on_hold', 'cancelled'].includes(s)))
  })

  it('moves rows from the old meaning of consular_interview to interview_scheduled without logging them', () => {
    expect(sql).toMatch(/DISABLE TRIGGER eb3_cases_log_stage/)
    expect(sql).toMatch(/UPDATE public\.eb3_cases SET stage = 'interview_scheduled' WHERE stage = 'consular_interview';/)
    expect(sql).toMatch(/ENABLE TRIGGER eb3_cases_log_stage/)
  })
})

describe('migration 026 events', () => {
  it('adds the staff-only milestone_update kind', () => {
    expect(sql).toMatch(/kind IN \('stage_change', 'note', 'milestone_update'\)/)
    expect(sql).toMatch(/kind = 'milestone_update'[\s\S]*?NOT client_visible/)
  })

  it('relabels from_stage of old events that left consular_interview, so history stays continuous', () => {
    expect(sql).toMatch(/UPDATE\s+public\.eb3_events\s+SET\s+from_stage\s*=\s*'interview_scheduled'\s+WHERE\s+from_stage\s*=\s*'consular_interview'\s*;/)
  })

  it('makes stage changes visible to the client, old rows included', () => {
    expect(sql).toMatch(/UPDATE public\.eb3_events SET client_visible = true WHERE kind = 'stage_change';/)
    expect(fnBody('eb3_cases_log_stage')).toMatch(/client_visible\)\s*VALUES \(NEW\.id, 'stage_change', CASE WHEN TG_OP = 'UPDATE' THEN OLD\.stage END, NEW\.stage, true\)/)
  })
})

describe('migration 026 eb3_milestones access', () => {
  const policies = (sql.match(/CREATE POLICY[\s\S]*?;/g) ?? []).filter((p) => p.includes('public.eb3_milestones'))

  it('has four policies, each for staff or admin only', () => {
    expect(policies).toHaveLength(4)
    for (const p of policies) {
      expect(p).toMatch(/TO authenticated/)
      expect(p).toMatch(/public\.is_(staff_or_admin|admin)\(\)/)
    }
  })

  it('moves client_updated_at only when a field the client sees changes', () => {
    expect(sql).toMatch(/client_updated_at\s+timestamptz NOT NULL DEFAULT now\(\)/)
    const touch = fnBody('eb3_milestones_touch')
    expect(touch).toMatch(/TG_OP = 'INSERT'/)
    for (const col of ['flag', 'completed_on', 'client_note']) {
      expect(touch).toContain(`NEW.${col} IS DISTINCT FROM OLD.${col}`)
    }
    expect(touch).not.toContain('internal_note')
  })

  it('takes everything from anon and authenticated, then grants only what the policies use', () => {
    expect(sql).toContain('ALTER TABLE public.eb3_milestones ENABLE ROW LEVEL SECURITY;')
    expect(sql).toContain('REVOKE ALL ON TABLE public.eb3_milestones FROM anon, PUBLIC, authenticated;')
    expect(sql).toContain('GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.eb3_milestones TO authenticated;')
  })
})

describe('migration 026 portal_my_services', () => {
  const body = () => fnBody('portal_my_services')

  it('never selects money, notes meant for staff, or internal notes', () => {
    expect(body()).not.toMatch(/\b(fee|fee_total|notes|internal_note)\b/)
  })

  it('never leaks a whole row (no row-to-json or star expansion)', () => {
    expect(body()).not.toMatch(/to_jsonb\(|row_to_json\(|to_json\(/)
    expect(body()).not.toMatch(/select\s+\*|\b\w+\.\*/i)
  })

  it('shows the client note and only client-visible events', () => {
    expect(body()).toMatch(/m\.client_note/)
    expect(body()).toMatch(/e\.client_visible/)
  })

  it('dates milestones by their client-visible change, so an internal-note edit stays invisible', () => {
    expect(body()).toMatch(/'updated_at', m\.client_updated_at/)
    expect(body()).not.toMatch(/m\.updated_at/)
  })

  it('stays callable by signed-in users only', () => {
    expect(sql).toContain('REVOKE ALL ON FUNCTION public.portal_my_services() FROM PUBLIC, anon;')
    expect(sql).toContain('GRANT EXECUTE ON FUNCTION public.portal_my_services() TO authenticated;')
  })

  it('keeps the other three result sections', () => {
    for (const key of ["'clients'", "'jobs'", "'cases'"]) expect(body()).toContain(key)
  })
})
