// apps/internal_app/__tests__/lib/crm/migration-048.test.ts
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

const sql = readFileSync(join(__dirname, '../../../supabase/migrations/048_crm_chatbotx_cron_auth.sql'), 'utf8')

const statements = sql
  .split(';')
  .map((x) => x.replace(/--.*$/gm, '').trim())
  .filter(Boolean)

describe('migration 048 safety', () => {
  it('runs in one transaction', () => {
    expect(sql.trimStart().replace(/^(--.*\n|\s*\n)*/, '')).toMatch(/^BEGIN;/)
    expect(sql.trim().endsWith('COMMIT;')).toBe(true)
  })
  it('has no DROP anywhere (the MCP tool rejects it) and never auth.role()', () => {
    expect(sql).not.toMatch(/drop/i)
    expect(sql).not.toMatch(/auth\.role\(\)/)
  })
  it('header names the purpose and 049 as next', () => {
    const header = sql.slice(0, sql.indexOf('BEGIN;'))
    expect(header).toMatch(/crm-chatbotx-sync/)
    expect(header).toMatch(/SQL editor/)
    expect(header).toMatch(/049/)
  })
  it('schedules nothing yet', () => {
    expect(sql).not.toMatch(/cron\.schedule/)
  })
})

describe('migration 048 vault secret', () => {
  it('creates the secret only when absent, with a random value', () => {
    expect(sql).toMatch(/IF NOT EXISTS \(SELECT 1 FROM vault\.secrets WHERE name = 'crm_chatbotx_sync_secret'\)/)
    expect(sql).toMatch(/vault\.create_secret\(\s*encode\(extensions\.gen_random_bytes\(32\), 'hex'\),\s*'crm_chatbotx_sync_secret'/)
  })
  it('never selects or returns the secret value outside the comparison', () => {
    expect(sql).not.toMatch(/RETURNS (text|jsonb|record|setof)/i)
  })
})

describe('migration 048 crm_chat_sync_authorized', () => {
  it('is a stable pinned definer returning boolean', () => {
    expect(sql).toMatch(/CREATE OR REPLACE FUNCTION public\.crm_chat_sync_authorized\(p_secret text\)\s+RETURNS boolean/)
    expect(sql).toMatch(/LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public/)
  })
  it('is false for null/empty and compares to the vault secret', () => {
    expect(sql).toMatch(/coalesce\(p_secret, ''\) <> ''/)
    expect(sql).toMatch(/FROM vault\.decrypted_secrets\s+WHERE name = 'crm_chatbotx_sync_secret'\s+AND decrypted_secret = p_secret/)
  })
  it('executes for service_role only', () => {
    expect(sql).toMatch(/REVOKE EXECUTE ON FUNCTION public\.crm_chat_sync_authorized\(text\) FROM PUBLIC, anon, authenticated;/)
    expect(sql).toMatch(/GRANT EXECUTE ON FUNCTION public\.crm_chat_sync_authorized\(text\) TO service_role;/)
    for (const g of statements.filter((x) => /^GRANT\b/i.test(x))) {
      expect(g).not.toMatch(/\b(authenticated|anon|PUBLIC)\b/)
    }
  })
})

describe('migration 048 sync lease', () => {
  it('adds a lease column idempotently', () => {
    expect(sql).toMatch(/ALTER TABLE public\.crm_chat_sync_state ADD COLUMN IF NOT EXISTS lease_until timestamptz;/)
  })
  it('acquire is atomic, pinned and service_role only', () => {
    expect(sql).toMatch(/CREATE OR REPLACE FUNCTION public\.crm_chat_sync_acquire\(p_seconds int\)\s+RETURNS boolean/)
    expect(sql).toMatch(/WHERE id = 1 AND \(lease_until IS NULL OR lease_until < now\(\)\)/)
    expect(sql).toMatch(/RETURN v_rows = 1;/)
    expect(sql).toMatch(/REVOKE EXECUTE ON FUNCTION public\.crm_chat_sync_acquire\(int\) FROM PUBLIC, anon, authenticated;/)
    expect(sql).toMatch(/GRANT EXECUTE ON FUNCTION public\.crm_chat_sync_acquire\(int\) TO service_role;/)
  })
  it('release clears the lease, pinned and service_role only', () => {
    expect(sql).toMatch(/CREATE OR REPLACE FUNCTION public\.crm_chat_sync_release\(\)\s+RETURNS void/)
    expect(sql).toMatch(/SET lease_until = NULL WHERE id = 1/)
    expect(sql).toMatch(/REVOKE EXECUTE ON FUNCTION public\.crm_chat_sync_release\(\) FROM PUBLIC, anon, authenticated;/)
    expect(sql).toMatch(/GRANT EXECUTE ON FUNCTION public\.crm_chat_sync_release\(\) TO service_role;/)
  })
  it('both new functions are SECURITY DEFINER with a pinned search_path', () => {
    expect((sql.match(/SECURITY DEFINER SET search_path = public/g) ?? []).length).toBe(3)
  })
})
