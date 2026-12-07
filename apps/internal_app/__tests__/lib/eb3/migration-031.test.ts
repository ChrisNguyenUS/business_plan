// apps/internal_app/__tests__/lib/eb3/migration-031.test.ts
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

const dir = join(__dirname, '../../../supabase/migrations')
const sql031 = readFileSync(join(dir, '031_portal_job_details.sql'), 'utf8')
const sql026 = readFileSync(join(dir, '026_eb3_portal_slice_a.sql'), 'utf8')

function fnBody(sql: string, name: string): string {
  const m = new RegExp(`CREATE (?:OR REPLACE )?FUNCTION public\\.${name}\\([\\s\\S]*?\\$\\$([\\s\\S]*?)\\$\\$;`).exec(sql)
  if (!m) throw new Error(`function ${name} not found`)
  return m[1]
}

const OLD_STEP = "                          'owner', s.owner, 'status', s.status, 'client_note', s.client_note)\n"
const NEW_STEP =
  "                          'owner', s.owner, 'status', s.status, 'client_note', s.client_note,\n" +
  "                          'description_en', s.description_en, 'description_vi', s.description_vi,\n" +
  "                          'completed_at', CASE WHEN s.status = 'done' THEN s.completed_at END)\n"

describe('migration 031 portal job details', () => {
  it('is one transaction', () => {
    expect(sql031.trimStart().startsWith('-- 031_portal_job_details.sql')).toBe(true)
    expect(sql031).toContain('BEGIN;')
    expect(sql031.trimEnd().endsWith('COMMIT;')).toBe(true)
  })

  it('changes only the step object of the 026 function', () => {
    const body026 = fnBody(sql026, 'portal_my_services')
    expect(body026).toContain(OLD_STEP)
    expect(fnBody(sql031, 'portal_my_services')).toBe(body026.replace(OLD_STEP, NEW_STEP))
  })

  it('keeps the function hardened', () => {
    expect(sql031).toContain("CREATE OR REPLACE FUNCTION public.portal_my_services()\nRETURNS jsonb\nLANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$")
    expect(sql031).toContain('REVOKE ALL ON FUNCTION public.portal_my_services() FROM PUBLIC, anon;')
    expect(sql031).toContain('GRANT EXECUTE ON FUNCTION public.portal_my_services() TO authenticated;')
    expect(fnBody(sql031, 'portal_my_services')).toContain('c.user_id = auth.uid()')
    expect(fnBody(sql031, 'portal_my_services')).toContain('WHERE s.job_id = j.id AND s.client_visible')
  })

  it('never exposes staff-only job or step fields', () => {
    const body = fnBody(sql031, 'portal_my_services')
    expect(body).not.toMatch(/\bfee\b/)
    expect(body).not.toMatch(/\bnotes\b/)
    expect(body).not.toContain('internal_note')
    expect(body).not.toContain('deadline')
    expect(body).not.toContain('j.description')
  })

  it('adds no tables, policies or table grants', () => {
    expect(sql031).not.toContain('CREATE TABLE')
    expect(sql031).not.toContain('CREATE POLICY')
    expect(sql031).not.toMatch(/GRANT [A-Z, ]+ ON TABLE/)
    expect(sql031).not.toContain('ALTER TABLE')
  })
})
