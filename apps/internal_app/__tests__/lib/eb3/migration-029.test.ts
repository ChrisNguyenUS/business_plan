// apps/internal_app/__tests__/lib/eb3/migration-029.test.ts
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

const sql = readFileSync(join(__dirname, '../../../supabase/migrations/029_eb3_messages.sql'), 'utf8')

function fnBody(name: string): string {
  const m = new RegExp(`CREATE (?:OR REPLACE )?FUNCTION public\\.${name}\\([\\s\\S]*?\\$\\$([\\s\\S]*?)\\$\\$;`).exec(sql)
  if (!m) throw new Error(`function ${name} not found`)
  return m[1]
}
const policiesOn = (table: string) => (sql.match(/CREATE POLICY[\s\S]*?;/g) ?? []).filter((p) => p.includes(` ON ${table}`))

const RPCS = ['portal_my_messages', 'portal_unread_messages', 'portal_send_message', 'portal_mark_messages_read', 'portal_my_activity']

describe('migration 029 messages', () => {
  it('is one transaction', () => {
    expect(sql.trimStart().startsWith('-- 029_eb3_messages.sql')).toBe(true)
    expect(sql).toContain('BEGIN;')
    expect(sql.trimEnd().endsWith('COMMIT;')).toBe(true)
  })

  it('creates the table before anything reads it', () => {
    const created = sql.indexOf('CREATE TABLE public.eb3_messages')
    expect(created).toBeGreaterThan(-1)
    expect(sql.search(/(FROM|INTO|ON|UPDATE) public\.eb3_messages\b/)).toBeGreaterThan(created)
  })

  it('locks the table down', () => {
    expect(sql).toContain('ALTER TABLE public.eb3_messages ENABLE ROW LEVEL SECURITY;')
    expect(sql).toContain('REVOKE ALL ON TABLE public.eb3_messages FROM anon, PUBLIC, authenticated;')
    expect(sql).toContain('GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.eb3_messages TO authenticated;')
  })

  it('gives every policy to staff or admin; staff insert only as staff; delete is admin only', () => {
    const policies = policiesOn('public.eb3_messages')
    expect(policies).toHaveLength(4)
    for (const p of policies) {
      expect(p).toContain('TO authenticated')
      expect(p).toMatch(/public\.is_(staff_or_admin|admin)\(\)/)
    }
    expect(policies.find((p) => p.includes('FOR INSERT'))).toContain("sender = 'staff'")
    const del = policies.find((p) => p.includes('FOR DELETE')) ?? ''
    expect(del).toContain('public.is_admin()')
    expect(del).not.toContain('is_staff_or_admin')
  })

  it('keeps email columns on staff messages only', () => {
    expect(sql).toContain("CHECK (sender = 'staff' OR (email_status IS NULL AND email_error IS NULL))")
  })

  it('hardens every function', () => {
    for (const name of RPCS) {
      expect(sql).toMatch(new RegExp(`FUNCTION public\\.${name}\\([^)]*\\)[\\s\\S]*?SECURITY DEFINER SET search_path = ''`))
      expect(sql).toMatch(new RegExp(`REVOKE ALL ON FUNCTION public\\.${name}\\([^)]*\\) FROM PUBLIC, anon;`))
      expect(sql).toMatch(new RegExp(`GRANT EXECUTE ON FUNCTION public\\.${name}\\([^)]*\\) TO authenticated;`))
    }
    expect(sql).toContain('REVOKE EXECUTE ON FUNCTION public.eb3_messages_touch() FROM PUBLIC, anon, authenticated;')
  })

  it('sets author and trims on insert, freezes content on update, but lets a deleted author become NULL', () => {
    const body = fnBody('eb3_messages_touch')
    expect(body).toContain('NEW.author_id := auth.uid();')
    expect(body).toContain('NEW.body := btrim(NEW.body);')
    expect(body).toContain('NEW.body IS DISTINCT FROM OLD.body')
    expect(body).toContain('NEW.sender IS DISTINCT FROM OLD.sender')
    expect(body).toContain('NEW.eb3_case_id IS DISTINCT FROM OLD.eb3_case_id')
    expect(body).toContain('NEW.created_at IS DISTINCT FROM OLD.created_at')
    expect(body).toContain('(NEW.author_id IS DISTINCT FROM OLD.author_id AND NEW.author_id IS NOT NULL)')
    expect(body).toContain("ERRCODE = '23514'")
  })

  it('checks ownership in every client RPC', () => {
    for (const name of RPCS) expect(fnBody(name)).toContain('c.user_id = auth.uid()')
  })

  it('never hands a client email columns, the author id or staff-only notes', () => {
    for (const name of RPCS) {
      const body = fnBody(name)
      expect(body).not.toMatch(/email_/)
      expect(body).not.toContain("'author_id'")
      expect(body).not.toContain('internal_note')
      expect(body).not.toContain('created_by')
      expect(body).not.toContain('resolved_by')
    }
  })

  it('blocks cancelled cases, bad lengths and floods when the client sends', () => {
    const body = fnBody('portal_send_message')
    expect(body).toContain("x.stage <> 'cancelled'")
    expect(body).toContain('NOT BETWEEN 1 AND 4000')
    expect(body).toContain(">= 30")
    expect(body).toContain("interval '1 hour'")
    expect(body).toContain("'client'")
  })

  it('pages messages by 100 and activity by 50', () => {
    expect(fnBody('portal_my_messages')).toContain('LIMIT 100')
    expect(fnBody('portal_my_activity')).toContain('LIMIT 50')
  })

  it('pages activity inclusively so same-time rows at a page edge are not skipped', () => {
    expect(fnBody('portal_my_activity')).toContain('u.at <= p_before')
  })

  it('shows a review note only when the document needs action, and only client-visible events', () => {
    const body = fnBody('portal_my_activity')
    expect(body).toContain("CASE WHEN r.status = 'action_required' THEN r.review_note END")
    expect(body.match(/review_note/g)).toHaveLength(1)
    expect(body).toContain('e.client_visible')
    expect(body).toContain("s.sender = 'staff'")
  })
})
