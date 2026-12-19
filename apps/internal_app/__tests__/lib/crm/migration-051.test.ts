// apps/internal_app/__tests__/lib/crm/migration-051.test.ts
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

const sql = readFileSync(join(__dirname, '../../../supabase/migrations/051_crm_chat_send_failed.sql'), 'utf8')
const sql047 = readFileSync(join(__dirname, '../../../supabase/migrations/047_crm_chat_contact.sql'), 'utf8')

function fnBody(): string {
  const m = /CREATE OR REPLACE FUNCTION public\.crm_mark_send_failed\(/.exec(sql)
  if (!m) throw new Error('crm_mark_send_failed not found')
  return sql.slice(m.index, sql.indexOf('$$;', m.index))
}
const statements = sql
  .split(';')
  .map((x) => x.replace(/--.*$/gm, '').trim())
  .filter(Boolean)

describe('migration 051 safety', () => {
  it('runs in one transaction', () => {
    expect(sql.trimStart().replace(/^(--.*\n|\s*\n)*/, '')).toMatch(/^BEGIN;/)
    expect(sql.trim().endsWith('COMMIT;')).toBe(true)
  })
  it('has no DROP anywhere and never auth.role()', () => {
    expect(sql).not.toMatch(/drop/i)
    expect(sql).not.toMatch(/auth\.role\(\)/)
  })
  it('header names 046/047/049 and 052 as next', () => {
    const header = sql.slice(0, sql.indexOf('BEGIN;'))
    expect(header).toMatch(/crm_mark_send_failed/)
    expect(header).toMatch(/047/)
    expect(header).toMatch(/052/)
  })
})

describe('migration 051 column and grants', () => {
  it('adds a nullable timestamptz column only', () => {
    expect(sql).toMatch(/ALTER TABLE public\.crm_messages ADD COLUMN delivery_failed_at timestamptz;/)
  })
  it('is a pinned definer for service_role only', () => {
    expect(sql).toMatch(/crm_mark_send_failed\(p_external_message_id text\)\s+RETURNS boolean/)
    expect(fnBody()).toMatch(/SECURITY DEFINER SET search_path = public/)
    expect(sql).toMatch(/REVOKE EXECUTE ON FUNCTION public\.crm_mark_send_failed\(text\) FROM PUBLIC, anon, authenticated;/)
    expect(sql).toMatch(/GRANT EXECUTE ON FUNCTION public\.crm_mark_send_failed\(text\) TO service_role;/)
    for (const g of statements.filter((x) => /^GRANT\b/i.test(x) && /crm_mark_send_failed/.test(x))) {
      expect(g).not.toMatch(/\b(authenticated|anon|PUBLIC)\b/)
    }
  })
})

describe('migration 051 marking', () => {
  it('only marks a CRM send: outbound, sent_by set, not already marked', () => {
    const f = fnBody()
    const u = /UPDATE public\.crm_messages m([\s\S]*?);/.exec(f)
    expect(u).not.toBeNull()
    expect(u![1]).toMatch(/SET delivery_failed_at = now\(\)/)
    expect(u![1]).toMatch(/m\.direction = 'out'/)
    expect(u![1]).toMatch(/m\.sent_by IS NOT NULL/)
    expect(u![1]).toMatch(/m\.delivery_failed_at IS NULL/)
    expect(f).toMatch(/IF NOT FOUND THEN\s+RETURN false;/)
  })
  it('takes the crm_ingest_chat advisory lock before writing', () => {
    const f = fnBody()
    expect(f).toMatch(/pg_advisory_xact_lock\(hashtext\('chatbotx:' \|\| v_contact_id\)\)/)
    expect(f.indexOf('pg_advisory_xact_lock')).toBeLessThan(f.indexOf('UPDATE public.crm_messages'))
  })
})

describe('migration 051 stamp recompute', () => {
  const f = () => fnBody()
  it('recomputes outbound, human reply and last_contacted from non-failed messages only', () => {
    const x = f()
    expect(x).toMatch(/last_outbound_at\s*=\s*s\.out_at/)
    expect(x).toMatch(/last_human_reply_at\s*=\s*s\.human_at/)
    expect(x).toMatch(/last_contacted_at\s*=\s*GREATEST\(s\.reached_at, s\.human_at\)/)
    expect((x.match(/m\.delivery_failed_at IS NULL/g) ?? []).length).toBe(3) // update guard + 2 subselects
    expect(x).toMatch(/m\.direction = 'out' AND m\.sender_type = 'user'/)
    expect(x).toMatch(/i\.outcome IN \('reached', 'refused'\)/)
  })
  it('uses the same formula pieces as 047 (LEAST(sent_at, now()), reached/refused)', () => {
    expect(sql047).toMatch(/last_contacted_at\s*=\s*GREATEST\(s\.reached_at, s\.human_at\)/)
    expect(sql047).toMatch(/max\(LEAST\(m\.sent_at, now\(\)\)\)/)
    expect(f()).toMatch(/max\(LEAST\(m\.sent_at, now\(\)\)\)/)
  })
  it('leaves inbound and attempt stamps alone', () => {
    expect(f()).not.toMatch(/last_inbound_at\s*=/)
    expect(f()).not.toMatch(/last_attempt_at\s*=/)
  })
})

describe('migration 051 crm_move_channel_link', () => {
  const fn = (src: string) => {
    const m = /CREATE OR REPLACE FUNCTION public\.crm_move_channel_link\(/.exec(src)
    if (!m) throw new Error('crm_move_channel_link not found')
    return src.slice(m.index, src.indexOf('$$;', m.index))
  }
  it('is the 047 definition plus delivery_failed_at IS NULL on outbound and human stamps only', () => {
    const stripped = fn(sql).replace(/\n\s+AND m\.delivery_failed_at IS NULL/g, '')
    expect(stripped).toBe(fn(sql047))
    expect((fn(sql).match(/delivery_failed_at IS NULL/g) ?? []).length).toBe(2)
  })
  it('keeps the admin guard and the authenticated-only grants', () => {
    expect(fn(sql)).toMatch(/IF NOT public\.is_admin\(\) THEN/)
    expect(sql).toMatch(/REVOKE EXECUTE ON FUNCTION public\.crm_move_channel_link\(uuid, uuid\) FROM PUBLIC, anon;/)
    expect(sql).toMatch(/GRANT EXECUTE ON FUNCTION public\.crm_move_channel_link\(uuid, uuid\) TO authenticated;/)
  })
})
