import { readFileSync } from 'node:fs'
import { join } from 'node:path'

const sql = readFileSync(join(__dirname, '../../../supabase/migrations/058_crm_push_notifications.sql'), 'utf8')
const functions = [...sql.matchAll(/CREATE FUNCTION public\.(\w+)\(/g)].map((m) => m[1])

describe('migration 058: push notifications', () => {
  it('runs in one transaction and has no DROP', () => {
    expect(sql).toMatch(/^BEGIN;/m)
    expect(sql.trim().endsWith('COMMIT;')).toBe(true)
    expect(sql).not.toMatch(/\bdrop\b/i)
  })
  it('closes both tables to app users', () => {
    expect(sql).toMatch(/REVOKE ALL ON TABLE public\.crm_push_subscriptions, public\.crm_push_queue FROM PUBLIC, anon, authenticated/)
    expect(sql).not.toMatch(/CREATE POLICY/)
    expect(sql).not.toMatch(/ON TABLE[^;]*TO authenticated/)
  })
  it('revokes every function from PUBLIC and anon, and opens only three to signed-in users', () => {
    expect(functions).toHaveLength(11)
    for (const f of functions) expect(sql).toMatch(new RegExp(`REVOKE EXECUTE ON FUNCTION public\\.${f}\\([^)]*\\)[ ]+FROM PUBLIC, anon`))
    const open = [...sql.matchAll(/GRANT EXECUTE ON FUNCTION public\.(\w+)\([^)]*\)\s+TO authenticated/g)].map((m) => m[1])
    expect(open.sort()).toEqual(['crm_push_remove', 'crm_push_save', 'crm_push_test'])
  })
  it('sets search_path on every function', () => {
    expect(sql.match(/SET search_path = public/g)).toHaveLength(functions.length)
  })
})
