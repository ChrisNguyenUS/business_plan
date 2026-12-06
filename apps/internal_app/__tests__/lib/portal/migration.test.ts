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
    expect(sql).not.toMatch(/CREATE POLICY[^;]*client_portal_invites/)
  })

  it('stops linked clients reading their raw clients and cases rows (SSN, notes)', () => {
    expect(sql).toMatch(/DROP POLICY "clients read" ON public\.clients;\s*CREATE POLICY "clients read" ON public\.clients\s+FOR SELECT TO authenticated\s+USING \(\(select public\.is_staff_or_admin\(\)\)\);/)
    expect(sql).toMatch(/DROP POLICY "cases read" ON public\.cases;\s*CREATE POLICY "cases read" ON public\.cases\s+FOR SELECT TO authenticated\s+USING \(\(select public\.is_staff_or_admin\(\)\)\);/)
    const policies = sql.match(/CREATE POLICY[\s\S]*?;/g) ?? []
    for (const p of policies) expect(p).not.toMatch(/auth\.uid\(\)/)
  })

  it('makes every function SECURITY DEFINER with an empty search_path', () => {
    const headers = sql.match(/CREATE FUNCTION[\s\S]*?AS \$\$/g) ?? []
    expect(headers).toHaveLength(5)
    for (const h of headers) {
      expect(h).toMatch(/SECURITY DEFINER/)
      expect(h).toMatch(/SET search_path = ''/)
    }
  })

  it.each(['portal_auth_user_for_email(text)', 'portal_auth_user_by_id(uuid)'])('lets only the service role run %s', (sig) => {
    const s = sig.replace(/[()]/g, (c) => `\\${c}`)
    expect(sql).toMatch(new RegExp(`REVOKE ALL ON FUNCTION public\\.${s} FROM PUBLIC, anon, authenticated;`))
    expect(sql).toMatch(new RegExp(`GRANT EXECUTE ON FUNCTION public\\.${s} TO service_role;`))
  })

  it('tells the invite whether an account already has a password', () => {
    expect(fnBody('portal_auth_user_for_email')).toMatch(/coalesce\(u\.encrypted_password, ''\) <> ''/)
    expect(fnBody('portal_auth_user_by_id')).toMatch(/coalesce\(u\.encrypted_password, ''\) <> ''/)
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

  it('never auto-links an account that also has a password or another sign-in method', () => {
    const body = fnBody('portal_link_by_google')
    expect(body).toMatch(/coalesce\(u\.encrypted_password, ''\) = ''/)
    expect(body).toMatch(/o\.provider <> 'google'/)
  })

  it('never auto-links a client an admin disconnected; an invite clears that', () => {
    expect(sql).toMatch(/ALTER TABLE public\.clients ADD COLUMN portal_disconnected_at timestamptz;/)
    expect(fnBody('portal_link_by_google')).toMatch(/portal_disconnected_at IS NULL/)
    expect(fnBody('claim_portal_invite')).toMatch(/portal_disconnected_at = NULL/)
  })
})
