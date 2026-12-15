// apps/internal_app/__tests__/lib/crm/migration-040.test.ts
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

const sql = readFileSync(join(__dirname, '../../../supabase/migrations/040_crm_followup_owner.sql'), 'utf8')

/** Text of one CREATE [OR REPLACE] FUNCTION, from its header to the end of its body. */
function fn(name: string): string {
  const m = new RegExp(`CREATE (?:OR REPLACE )?FUNCTION public\\.${name}\\(`).exec(sql)
  if (!m) throw new Error(`function ${name} not in 040`)
  return sql.slice(m.index, sql.indexOf('$$;', m.index))
}

describe('migration 040 follow-up columns', () => {
  it('knows the three outcomes, reached first and default', () => {
    expect(sql).toMatch(/outcome text NOT NULL DEFAULT 'reached'/)
    const m = /crm_interactions_outcome_known CHECK \(outcome IN \(([^)]*)\)\)/.exec(sql)
    expect(m?.[1].split(',').map((s) => s.trim().replace(/^'|'$/g, ''))).toEqual(['reached', 'no_answer', 'callback'])
  })
  it('lets people write outcome and next_follow_up_on but never last_attempt_at', () => {
    expect(sql).toMatch(/GRANT INSERT \(outcome\) ON TABLE public\.crm_interactions TO authenticated;/)
    expect(sql).toMatch(/GRANT UPDATE \(outcome\) ON TABLE public\.crm_interactions TO authenticated;/)
    expect(sql).toMatch(/GRANT INSERT \(next_follow_up_on\) ON TABLE public\.crm_prospects TO authenticated;/)
    expect(sql).toMatch(/GRANT UPDATE \(next_follow_up_on\) ON TABLE public\.crm_prospects TO authenticated;/)
    for (const line of sql.split('\n').filter((l) => /^\s*GRANT/.test(l))) expect(line).not.toMatch(/last_attempt_at/)
  })
  it('counts only real conversations as contact, every try as an attempt', () => {
    const body = fn('crm_touch_last_contacted')
    expect(body).toMatch(/FILTER \(WHERE outcome = 'reached'\)/)
    expect(body).toMatch(/last_attempt_at\s+=/)
    expect(sql).toMatch(/AFTER INSERT OR UPDATE OF occurred_at, outcome OR DELETE ON public\.crm_interactions/)
  })
  it('crm_log_interaction keeps its signature and writes outcome + next follow-up', () => {
    expect(sql).toMatch(/CREATE OR REPLACE FUNCTION public\.crm_log_interaction\(p_prospect_id uuid, p_interaction jsonb, p_stage jsonb DEFAULT NULL\)/)
    const body = fn('crm_log_interaction')
    expect(body).not.toMatch(/SECURITY DEFINER/)
    expect(body).toMatch(/p_interaction ->> 'outcome'/)
    expect(body).toMatch(/next_follow_up_on = NULLIF\(p_interaction ->> 'next_follow_up_on', ''\)::date/)
    expect(body).toMatch(/crm_use_convert/)
    expect(body).toMatch(/crm_not_found/)
  })
})

describe('migration 040 owner rules', () => {
  it('guards owner_id on insert and on owner changes', () => {
    expect(sql).toMatch(/BEFORE INSERT OR UPDATE OF owner_id ON public\.crm_prospects/)
    const body = fn('crm_guard_owner')
    expect(body).not.toMatch(/SECURITY DEFINER/)
    expect(body).toMatch(/v_me IS NULL OR public\.is_admin\(\)/)
    expect(body).toMatch(/OLD\.owner_id IS NULL AND NEW\.owner_id = v_me/)
    expect(body).toMatch(/crm_owner_admin_only/)
  })
  it('claims atomically, as the caller', () => {
    const body = fn('crm_claim_prospect')
    expect(body).not.toMatch(/SECURITY DEFINER/)
    expect(body).toMatch(/WHERE id = p_prospect_id AND owner_id IS NULL/)
    expect(body).toMatch(/crm_already_claimed/)
    expect(body).toMatch(/crm_not_found/)
    expect(sql).toMatch(/REVOKE EXECUTE ON FUNCTION public\.crm_claim_prospect\(uuid\) FROM PUBLIC, anon;/)
    expect(sql).toMatch(/GRANT EXECUTE ON FUNCTION public\.crm_claim_prospect\(uuid\) TO authenticated;/)
  })
})

describe('migration 040 safety', () => {
  it('the last-question view runs with the caller’s rights and is closed to anon', () => {
    expect(sql).toMatch(/CREATE VIEW public\.crm_last_questions WITH \(security_invoker = true\)/)
    expect(sql).toMatch(/REVOKE ALL ON TABLE public\.crm_last_questions FROM PUBLIC, anon, authenticated;/)
    expect(sql).toMatch(/GRANT SELECT ON TABLE public\.crm_last_questions TO authenticated;/)
  })
  it('the only definer function pins search_path and cannot be called by users', () => {
    const definers = [...sql.matchAll(/CREATE (?:OR REPLACE )?FUNCTION public\.(\w+)\([^)]*\)\s*RETURNS[^$]*?SECURITY DEFINER/g)].map((m) => m[1])
    expect(definers).toEqual(['crm_touch_last_contacted'])
    expect(fn('crm_touch_last_contacted')).toMatch(/SET search_path = public/)
    expect(sql).toMatch(/REVOKE EXECUTE ON FUNCTION public\.crm_touch_last_contacted\(\) FROM PUBLIC, anon, authenticated;/)
  })
  it('trigger-only functions cannot be called by users', () => {
    expect(sql).toMatch(/REVOKE EXECUTE ON FUNCTION public\.crm_guard_owner\(\) FROM PUBLIC, anon, authenticated;/)
  })
  it('drops nothing and runs in one transaction', () => {
    expect(sql).not.toMatch(/\bDROP\b/i)
    expect(sql).toMatch(/^BEGIN;$/m)
    expect(sql.trim().endsWith('COMMIT;')).toBe(true)
  })
})
