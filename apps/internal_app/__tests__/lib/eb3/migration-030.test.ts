import { readFileSync } from 'node:fs'
import { join } from 'node:path'

const sql = readFileSync(join(__dirname, '../../../supabase/migrations/030_client_profile.sql'), 'utf8')

function fnBody(name: string): string {
  const m = new RegExp(`CREATE (?:OR REPLACE )?FUNCTION public\\.${name}\\([\\s\\S]*?\\$\\$([\\s\\S]*?)\\$\\$;`).exec(sql)
  if (!m) throw new Error(`function ${name} not found`)
  return m[1]
}

const RPCS: [string, string][] = [
  ['portal_my_profile', ''],
  ['portal_update_my_phone', 'text'],
  ['portal_set_my_language', 'text'],
]

describe('migration 030 client profile', () => {
  it('is one transaction', () => {
    expect(sql.trimStart().startsWith('-- 030_client_profile.sql')).toBe(true)
    expect(sql).toContain('BEGIN;')
    expect(sql.trimEnd().endsWith('COMMIT;')).toBe(true)
  })

  it('adds the two client columns with the language check', () => {
    expect(sql).toMatch(/ADD COLUMN preferred_language text CHECK \(preferred_language IN \('vi', 'en'\)\)/)
    expect(sql).toContain('ADD COLUMN phone_updated_by_client_at timestamptz')
    expect(sql).not.toMatch(/public\.profiles/)
  })

  it('adds no table grants or policies', () => {
    expect(sql).not.toMatch(/GRANT [A-Z, ]+ ON TABLE/)
    expect(sql).not.toContain('CREATE POLICY')
  })

  it.each(RPCS)('hardens %s', (name, args) => {
    expect(sql).toMatch(new RegExp(`CREATE FUNCTION public\\.${name}\\([^)]*\\)[\\s\\S]*?SECURITY DEFINER SET search_path = ''`))
    expect(sql).toContain(`REVOKE ALL ON FUNCTION public.${name}(${args}) FROM PUBLIC, anon;`)
    expect(sql).toContain(`GRANT EXECUTE ON FUNCTION public.${name}(${args}) TO authenticated;`)
    expect(fnBody(name)).toContain('c.user_id = auth.uid()')
  })

  it('returns only the six profile keys from the newest owned row', () => {
    const body = fnBody('portal_my_profile')
    const keys = [...body.matchAll(/'([a-z_]+)', c\./g)].map((m) => m[1]).sort()
    expect(keys).toEqual(['email', 'first_name', 'last_name', 'middle_name', 'phone', 'preferred_language'])
    expect(body).toMatch(/ORDER BY c\.created_at DESC/)
    expect(body).toContain('LIMIT 1')
    for (const secret of ['ssn', 'a_number', 'passport', 'address', 'notes']) expect(body).not.toContain(secret)
  })

  it('validates the phone and stamps the client edit time', () => {
    const body = fnBody('portal_update_my_phone')
    expect(body).toContain("btrim(coalesce(p_phone, ''))")
    expect(body).toContain("'^[0-9+(). -]+$'")
    expect(body).toContain('char_length(v_phone) > 30')
    expect(body).toContain('NOT BETWEEN 7 AND 15')
    expect(body).toContain("RAISE EXCEPTION 'Enter a valid phone number.' USING ERRCODE = '22023'")
    expect(body).toContain("RAISE EXCEPTION 'No client record.' USING ERRCODE = '42501'")
    expect(body).toContain('phone_updated_by_client_at = now()')
  })

  it('accepts only vi or en as the language', () => {
    const body = fnBody('portal_set_my_language')
    expect(body).toContain("p_lang NOT IN ('vi', 'en')")
    expect(body).toContain("USING ERRCODE = '22023'")
    expect(body).toContain("RAISE EXCEPTION 'No client record.' USING ERRCODE = '42501'")
    expect(body).toContain('SET preferred_language = p_lang')
  })
})
