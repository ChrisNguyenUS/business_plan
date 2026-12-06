import { readFileSync } from 'node:fs'
import { join } from 'node:path'

const sql = readFileSync(join(__dirname, '../../../supabase/migrations/025_client_portal.sql'), 'utf8')

function fnBody(name: string): string {
  const m = new RegExp(`CREATE FUNCTION public\\.${name}\\([\\s\\S]*?\\$\\$([\\s\\S]*?)\\$\\$;`).exec(sql)
  if (!m) throw new Error(`function ${name} not found`)
  return m[1]
}

describe('migration 025 access rules', () => {
  it('locks the invites table away from every client role', () => {
    expect(sql).toMatch(/ALTER TABLE public\.client_portal_invites ENABLE ROW LEVEL SECURITY;/)
    expect(sql).toMatch(/REVOKE ALL ON public\.client_portal_invites FROM PUBLIC, anon, authenticated;/)
    expect(sql).not.toMatch(/CREATE POLICY/)
  })

  it('makes every function SECURITY DEFINER with an empty search_path', () => {
    const headers = sql.match(/CREATE FUNCTION[\s\S]*?AS \$\$/g) ?? []
    expect(headers).toHaveLength(4)
    for (const h of headers) {
      expect(h).toMatch(/SECURITY DEFINER/)
      expect(h).toMatch(/SET search_path = ''/)
    }
  })

  it('lets only the service role look up auth users by email', () => {
    expect(sql).toMatch(/REVOKE ALL ON FUNCTION public\.portal_auth_user_for_email\(text\) FROM PUBLIC, anon, authenticated;/)
    expect(sql).toMatch(/GRANT EXECUTE ON FUNCTION public\.portal_auth_user_for_email\(text\) TO service_role;/)
  })

  it.each(['claim_portal_invite(text)', 'portal_link_by_google()', 'portal_my_services()'])(
    '%s runs for signed-in users only',
    (sig) => {
      const s = sig.replace(/[()]/g, (c) => `\\${c}`)
      expect(sql).toMatch(new RegExp(`REVOKE ALL ON FUNCTION public\\.${s} FROM PUBLIC, anon;`))
      expect(sql).toMatch(new RegExp(`GRANT EXECUTE ON FUNCTION public\\.${s} TO authenticated;`))
    }
  )
})

describe('migration 025 data rules', () => {
  it('never returns money, wages, packages or internal notes to the portal', () => {
    expect(fnBody('portal_my_services')).not.toMatch(/\b(fee|fee_total|notes|internal_note|wage_amount|wage_unit|package_type|description)\b/)
  })

  it('returns only client-visible steps and events', () => {
    const body = fnBody('portal_my_services')
    expect(body).toMatch(/s\.client_visible/)
    expect(body).toMatch(/e\.client_visible/)
  })

  it('claims only when the invite email still matches the signed-in user and the client', () => {
    const body = fnBody('claim_portal_invite')
    expect(body).toMatch(/lower\(v_inv\.email\)/)
    expect(body).toMatch(/lower\(btrim\(coalesce\(v_client_email, ''\)\)\) <> lower\(v_inv\.email\)/)
  })

  it('auto-links only Google identities and never staff', () => {
    const body = fnBody('portal_link_by_google')
    expect(body).toMatch(/i\.provider = 'google'/)
    expect(body).toMatch(/role IN \('admin', 'staff'\)/)
  })
})
