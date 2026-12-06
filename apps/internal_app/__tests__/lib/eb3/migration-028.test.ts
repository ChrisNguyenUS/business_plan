import { readFileSync } from 'node:fs'
import { join } from 'node:path'

const sql = readFileSync(join(__dirname, '../../../supabase/migrations/028_eb3_family.sql'), 'utf8')

function fnBody(name: string): string {
  const m = new RegExp(`CREATE (?:OR REPLACE )?FUNCTION public\\.${name}\\([\\s\\S]*?\\$\\$([\\s\\S]*?)\\$\\$;`).exec(sql)
  if (!m) throw new Error(`function ${name} not found`)
  return m[1]
}
const policiesOn = (table: string) => (sql.match(/CREATE POLICY[\s\S]*?;/g) ?? []).filter((p) => p.includes(` ON ${table}`))

describe('migration 028 family', () => {
  it('creates the requests table before anything reads it', () => {
    const created = sql.indexOf('CREATE TABLE public.eb3_family_change_requests')
    expect(created).toBeGreaterThan(-1)
    expect(sql.search(/(FROM|INTO|ON) public\.eb3_family_change_requests\b/)).toBeGreaterThan(created)
  })

  it('locks the requests table down and gives clients no INSERT', () => {
    expect(sql).toContain('ALTER TABLE public.eb3_family_change_requests ENABLE ROW LEVEL SECURITY;')
    expect(sql).toContain('REVOKE ALL ON TABLE public.eb3_family_change_requests FROM anon, PUBLIC, authenticated;')
    expect(sql).toContain('GRANT SELECT, UPDATE, DELETE ON TABLE public.eb3_family_change_requests TO authenticated;')
    expect(sql).not.toMatch(/GRANT[^;]*INSERT[^;]*eb3_family_change_requests/)
  })

  it('gives every policy on the requests table to staff or admin only', () => {
    const policies = policiesOn('public.eb3_family_change_requests')
    expect(policies).toHaveLength(3)
    for (const p of policies) expect(p).toMatch(/public\.is_(staff_or_admin|admin)\(\)/)
    expect(policies.find((p) => p.includes('FOR DELETE'))).toContain('public.is_admin()')
  })

  it('hardens every function', () => {
    for (const name of ['portal_my_family', 'portal_request_family_change']) {
      expect(sql).toMatch(new RegExp(`FUNCTION public\\.${name}\\([^)]*\\)[\\s\\S]*?SECURITY DEFINER SET search_path = ''`))
      expect(sql).toMatch(new RegExp(`REVOKE ALL ON FUNCTION public\\.${name}\\([^)]*\\) FROM PUBLIC, anon;`))
      expect(sql).toMatch(new RegExp(`GRANT EXECUTE ON FUNCTION public\\.${name}\\([^)]*\\) TO authenticated;`))
    }
    for (const name of ['eb3_dependents_touch', 'eb3_family_change_requests_touch']) {
      expect(sql).toContain(`REVOKE EXECUTE ON FUNCTION public.${name}() FROM PUBLIC, anon, authenticated;`)
    }
  })

  it('never hands a client the internal note or a full passport number', () => {
    const body = fnBody('portal_my_family')
    expect(body).not.toContain('internal_note')
    expect(body).not.toContain('created_by')
    expect(body).not.toContain('resolved_by')
    expect(body.replace(/right\((c|d)\.passport_number, 4\)/g, '')).not.toContain('passport_number')
    expect(body).not.toMatch(/\bssn\b|a_number|address|notes/)
  })

  it('checks ownership, cancelled cases and the open-request cap in the request RPC', () => {
    const body = fnBody('portal_request_family_change')
    expect(body).toContain('c.user_id = auth.uid()')
    expect(body).toContain("x.stage <> 'cancelled'")
    expect(body).toContain('>= 20')
    expect(body).toContain("'family_update'")
  })

  it('adds family_update as a staff-only event kind and keeps document_update', () => {
    expect(sql).toContain("'document_update', 'family_update'")
    expect(sql).toMatch(/kind = 'family_update'[\s\S]*?NOT client_visible\)/)
  })

  it('derives full_name and keeps name parts short enough for its 200-char check', () => {
    expect(fnBody('eb3_dependents_touch')).toContain("NEW.full_name := concat_ws(' ', NEW.first_name, NEW.middle_name, NEW.last_name)")
    expect(sql).toMatch(/first_name[\s\S]*?BETWEEN 1 AND 60/)
  })

  it('validates passport numbers in both tables', () => {
    expect(sql.match(/passport_number ~ '\^\[A-Z0-9\]\{5,20\}\$'/g)).toHaveLength(2)
  })

  it('marks principal requests with for_principal, caps the label and returns the flag', () => {
    expect(sql).toMatch(/for_principal\s+boolean NOT NULL DEFAULT false/)
    expect(sql).toMatch(/CHECK \(NOT for_principal OR dependent_id IS NULL\)/)
    const req = fnBody('portal_request_family_change')
    expect(req).toContain('for_principal')
    expect(req).toContain('(p_dependent_id IS NULL)')
    expect(req).toMatch(/left\(coalesce\(nullif\(btrim\(v_label\), ''\), 'Client'\), 200\)/)
    expect(fnBody('portal_my_family')).toContain("'for_principal', q.for_principal")
  })
})
