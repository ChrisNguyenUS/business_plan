import { readFileSync } from 'node:fs'
import { join } from 'node:path'

const sql = readFileSync(join(__dirname, '../../../supabase/migrations/038_crm_core.sql'), 'utf8')

function quotedList(re: RegExp): string[] {
  const match = re.exec(sql)
  if (!match) throw new Error(`not found in 038: ${re}`)
  return match[1].split(',').map((s) => s.trim().replace(/^'|'$/g, ''))
}

// The CRM app (Plan 2) keeps its own copy in apps/crm/src/lib/crm/stages.ts and
// tests it against this same file; these literals pin the database side.
const STAGES = ['new', 'consulting', 'hot', 'appointment', 'deciding', 'signed', 'lost']
const CHANNELS = ['call', 'messenger', 'zalo', 'in_person']
const TOPICS = ['cost', 'wait_time', 'documents', 'employer', 'location', 'dependents', 'visa_bulletin', 'other']
const LOST = ['not_eligible', 'declined', 'no_response', 'price', 'other']
const SOURCES = ['fb_ads', 'tiktok', 'referral', 'chatbotx', 'website', 'other']
const PROVIDERS = ['facebook', 'zalo', 'chatbotx', 'other']

describe('migration 038 keys', () => {
  it('knows the seven stages, in order', () => {
    expect(quotedList(/crm_prospects_stage_known CHECK \(stage IN \(([^)]*)\)\)/)).toEqual(STAGES)
  })
  it('knows the four channels', () => {
    expect(quotedList(/channel\s+text NOT NULL CHECK \(channel IN \(([^)]*)\)\)/)).toEqual(CHANNELS)
  })
  it('knows the eight topics', () => {
    expect(quotedList(/topics <@ ARRAY\[([^\]]*)\]::text\[\]/)).toEqual(TOPICS)
  })
  it('knows the lost reasons, sources and providers', () => {
    expect(quotedList(/lost_reason IN \(([^)]*)\)/)).toEqual(LOST)
    expect(quotedList(/source IN \(([^)]*)\)/)).toEqual(SOURCES)
    expect(quotedList(/provider\s+text NOT NULL CHECK \(provider IN \(([^)]*)\)\)/)).toEqual(PROVIDERS)
  })
})

describe('migration 038 access', () => {
  const tables = ['crm_prospects', 'crm_interactions', 'crm_stage_events', 'crm_channel_links']

  it.each(tables)('turns on RLS for %s', (t) => {
    expect(sql).toMatch(new RegExp(`ALTER TABLE public\\.${t}\\s+ENABLE ROW LEVEL SECURITY;`))
  })

  it('revokes everything from PUBLIC, anon and authenticated before granting', () => {
    expect(sql).toMatch(/REVOKE ALL ON TABLE public\.crm_prospects, public\.crm_interactions, public\.crm_stage_events, public\.crm_channel_links FROM PUBLIC, anon, authenticated;/)
  })

  it('never grants the system columns of crm_prospects to authenticated', () => {
    const grants = sql.match(/GRANT (?:INSERT|UPDATE) \(([^)]*)\) ON TABLE public\.crm_prospects TO authenticated;/g) ?? []
    expect(grants).toHaveLength(2)
    for (const g of grants) {
      for (const col of ['converted_client_id', 'converted_eb3_case_id', 'last_contacted_at', 'last_inbound_at', 'stage_changed_at', 'created_by', 'phone_normalized']) {
        expect(g).not.toContain(col)
      }
    }
  })

  it('never lets authenticated move an interaction to another prospect or rewrite its author', () => {
    const upd = /GRANT UPDATE \(([^)]*)\) ON TABLE public\.crm_interactions TO authenticated;/.exec(sql)
    expect(upd).not.toBeNull()
    expect(upd![1]).not.toContain('prospect_id')
    expect(upd![1]).not.toContain('author_id')
  })

  it('gates every policy on is_crm_user or is_admin, never on auth.role()', () => {
    expect(sql).not.toMatch(/auth\.role\(\)/)
    const policies = sql.match(/CREATE POLICY[\s\S]*?;/g) ?? []
    expect(policies.length).toBeGreaterThanOrEqual(12)
    for (const p of policies) {
      expect(p).toMatch(/TO authenticated/)
      expect(p).toMatch(/is_crm_user\(\)|is_admin\(\)/)
    }
  })

  it('closes every definer function to anon', () => {
    // [^$]*? stops at the function body ($$), so a non-definer function never
    // borrows the SECURITY DEFINER of the next one.
    const definers = [...sql.matchAll(/CREATE (?:OR REPLACE )?FUNCTION public\.(\w+)\([^)]*\)\s*RETURNS[^$]*?SECURITY DEFINER/g)].map((m) => m[1])
    expect(definers.sort()).toEqual(['crm_log_stage_change', 'crm_team', 'crm_touch_last_contacted'])
    for (const fn of definers) {
      expect(sql).toMatch(new RegExp(`REVOKE EXECUTE ON FUNCTION public\\.${fn}\\([^)]*\\) FROM PUBLIC, anon`))
    }
  })

  it('keeps signed reachable only through the convert function', () => {
    expect(sql).toMatch(/current_setting\('crm\.converting', true\)/)
    expect(sql).toMatch(/RAISE EXCEPTION 'crm_signed_only_by_convert'/)
    expect(sql).toMatch(/RAISE EXCEPTION 'crm_unsign_admin_only'/)
    expect(sql).toMatch(/CONSTRAINT crm_prospects_signed_has_client CHECK \(stage <> 'signed' OR converted_client_id IS NOT NULL\)/)
  })

  it('refuses to delete a client that a prospect was converted into', () => {
    expect(sql).toMatch(/converted_client_id\s+uuid UNIQUE REFERENCES public\.clients\(id\) ON DELETE RESTRICT/)
  })

  it('indexes last_contacted_at', () => {
    expect(sql).toMatch(/CREATE INDEX crm_prospects_last_contacted_idx ON public\.crm_prospects \(last_contacted_at\);/)
  })

  it('clears the conversion link when an admin unsigns a prospect', () => {
    const guard = /CREATE FUNCTION public\.crm_guard_stage\(\)[\s\S]*?\$\$;/.exec(sql)
    expect(guard).not.toBeNull()
    expect(guard![0]).toMatch(/NEW\.converted_client_id := NULL;/)
    expect(guard![0]).toMatch(/NEW\.converted_eb3_case_id := NULL;/)
  })
})
