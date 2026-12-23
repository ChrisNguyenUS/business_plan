// apps/internal_app/__tests__/lib/crm/migration-057.test.ts
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

const sql = readFileSync(join(__dirname, '../../../supabase/migrations/057_crm_last_called.sql'), 'utf8')

describe('migration 057: last call', () => {
  it('runs in one transaction, drops nothing, and gives no write grant', () => {
    expect(sql).toMatch(/^BEGIN;/m)
    expect(sql.trim().endsWith('COMMIT;')).toBe(true)
    expect(sql).not.toMatch(/\bdrop\b/i)
    expect(sql).not.toMatch(/^GRANT/m)
  })
  it('counts every call whatever its outcome, and only calls', () => {
    expect(sql).toMatch(/max\(occurred_at\) FILTER \(WHERE channel = 'call'\) AS called_at/)
  })
  it('keeps the 047 rule for last_contacted_at', () => {
    expect(sql).toMatch(/last_contacted_at = GREATEST\(s\.reached_at, p\.last_human_reply_at\)/)
    expect(sql).toMatch(/FILTER \(WHERE outcome IN \('reached', 'refused'\)\) AS reached_at/)
  })
  it('recomputes when the channel of a record is edited', () => {
    expect(sql).toMatch(/UPDATE OF occurred_at, outcome, channel OR DELETE/)
  })
  it('keeps the definer function closed', () => {
    expect(sql).toMatch(/REVOKE EXECUTE ON FUNCTION public\.crm_touch_last_contacted\(\) FROM PUBLIC, anon, authenticated/)
  })
})
