import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { EB3_STAGES, US_STAGES, VN_STAGES } from '@/lib/eb3/stages'

const sql = readFileSync(join(__dirname, '../../../supabase/migrations/021_eb3_cases.sql'), 'utf8')

function quotedList(re: RegExp): string[] {
  const match = re.exec(sql)
  if (!match) throw new Error(`not found in 021: ${re}`)
  return match[1].split(',').map((s) => s.trim().replace(/^'|'$/g, ''))
}

describe('migration 021 matches stages.ts', () => {
  it('knows exactly the stages of stages.ts, in order', () => {
    expect(quotedList(/eb3_cases_stage_known CHECK \(stage IN \(([^)]*)\)\)/)).toEqual([...EB3_STAGES])
  })

  it('ties the consular stages to the consular path', () => {
    expect(quotedList(/\(stage NOT IN \(([^)]*)\) OR path = 'vn_consular'\)/)).toEqual([...VN_STAGES])
  })

  it('ties the adjustment stages to the adjustment path', () => {
    expect(quotedList(/\(stage NOT IN \(([^)]*)\) OR path = 'us_aos'\)/)).toEqual([...US_STAGES])
  })
})

describe('migration 021 access rules', () => {
  const policies = sql.match(/CREATE POLICY[\s\S]*?;/g) ?? []

  it('has the eleven policies of spec §1.7, each for signed-in staff or admins only', () => {
    expect(policies).toHaveLength(11)
    for (const policy of policies) {
      expect(policy).toMatch(/TO authenticated/)
      expect(policy).toMatch(/public\.is_(staff_or_admin|admin)\(\)/)
    }
  })

  it('gives anon nothing and never lets anyone edit the timeline', () => {
    expect(sql).toContain('REVOKE ALL ON TABLE public.eb3_cases, public.eb3_events, public.eb3_dependents FROM anon, PUBLIC;')
    expect(sql).not.toMatch(/ON public\.eb3_events\s+FOR UPDATE/)
  })
})

// Supabase's default privileges give `authenticated` ALL on a new table,
// TRUNCATE included (TRUNCATE ignores RLS). 021 only revoked anon; 022 fixes it.
describe('migration 022 narrows the signed-in grants', () => {
  const fix = readFileSync(join(__dirname, '../../../supabase/migrations/022_eb3_grants.sql'), 'utf8')

  it('takes everything back from authenticated, then grants only what the policies use', () => {
    expect(fix).toContain('REVOKE ALL ON TABLE public.eb3_cases, public.eb3_events, public.eb3_dependents FROM authenticated;')
    expect(fix).toContain('GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.eb3_cases, public.eb3_dependents TO authenticated;')
    expect(fix).toContain('GRANT SELECT, INSERT, DELETE ON TABLE public.eb3_events TO authenticated;')
    expect(fix).not.toMatch(/^GRANT[^;]*(TRUNCATE|ALL)/m)
  })
})
