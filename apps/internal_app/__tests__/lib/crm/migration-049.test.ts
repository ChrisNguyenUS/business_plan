// apps/internal_app/__tests__/lib/crm/migration-049.test.ts
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

const sql = readFileSync(join(__dirname, '../../../supabase/migrations/049_crm_chat_facebook_name.sql'), 'utf8')
const sql047 = readFileSync(join(__dirname, '../../../supabase/migrations/047_crm_chat_contact.sql'), 'utf8')

function fnOf(src: string): string {
  const m = /CREATE OR REPLACE FUNCTION public\.crm_ingest_chat\(/.exec(src)
  if (!m) throw new Error('crm_ingest_chat not found')
  return src.slice(m.index, src.indexOf('$$;', m.index))
}
const b = () => fnOf(sql)

const statements = sql
  .split(';')
  .map((x) => x.replace(/--.*$/gm, '').trim())
  .filter(Boolean)

describe('migration 049 safety', () => {
  it('runs in one transaction', () => {
    expect(sql.trimStart().replace(/^(--.*\n|\s*\n)*/, '')).toMatch(/^BEGIN;/)
    expect(sql.trim().endsWith('COMMIT;')).toBe(true)
  })
  it('has no DROP anywhere and never auth.role()', () => {
    expect(sql).not.toMatch(/\bDROP\b/i)
    expect(sql).not.toMatch(/auth\.role\(\)/)
  })
  it('header names crm_ingest_chat, 047 and 050 as next', () => {
    const header = sql.slice(0, sql.indexOf('BEGIN;'))
    expect(header).toMatch(/crm_ingest_chat/)
    expect(header).toMatch(/047/)
    expect(header).toMatch(/050/)
  })
})

describe('migration 049 crm_ingest_chat grants', () => {
  it('is a pinned definer for service_role only, with the 047 signature', () => {
    expect(sql).toMatch(/CREATE OR REPLACE FUNCTION public\.crm_ingest_chat\(p jsonb\)\s+RETURNS jsonb/)
    expect(b()).toMatch(/SECURITY DEFINER SET search_path = public/)
    expect(sql).toMatch(/REVOKE EXECUTE ON FUNCTION public\.crm_ingest_chat\(jsonb\) FROM PUBLIC, anon, authenticated;/)
    expect(sql).toMatch(/GRANT EXECUTE ON FUNCTION public\.crm_ingest_chat\(jsonb\) TO service_role;/)
    for (const g of statements.filter((x) => /^GRANT\b/i.test(x))) {
      expect(g).not.toMatch(/\b(authenticated|anon|PUBLIC)\b/)
    }
  })
})

describe('migration 049 facebook_name', () => {
  it('treats the contact name as the Facebook name only on messenger/facebook with a non-empty name', () => {
    expect(b()).toMatch(/v_is_fb\s*:=\s*v_channel IN \('messenger', 'facebook'\) AND v_name IS NOT NULL;/)
  })
  it('sets facebook_name (clamped to 200) when creating a prospect', () => {
    const ins = /INSERT INTO public\.crm_prospects\s*\(([^)]*)\)\s*VALUES\s*\(([\s\S]*?)\)\s*RETURNING/.exec(b())
    expect(ins).not.toBeNull()
    expect(ins![1]).toMatch(/facebook_name/)
    expect(ins![1]).not.toMatch(/owner_id/)
    expect(ins![2]).toMatch(/CASE WHEN v_is_fb THEN left\(v_name, 200\) END/)
  })
  it('fills an existing prospect only when facebook_name is NULL or blank, never full_name', () => {
    const m = /IF v_is_fb THEN\s+UPDATE public\.crm_prospects pr([\s\S]*?)END IF;/.exec(b())
    expect(m).not.toBeNull()
    const u = m![1]
    expect(u).toMatch(/SET facebook_name = left\(v_name, 200\)/)
    expect(u).toMatch(/pr\.id = v_prospect_id/)
    expect(u).toMatch(/pr\.facebook_name IS NULL OR btrim\(pr\.facebook_name\) = ''/)
    expect(u).not.toMatch(/full_name/)
    expect((u.match(/SET /g) ?? []).length).toBe(1)
  })
  it('does the fill after the prospect id is known, before the message insert', () => {
    const x = b()
    const fill = x.indexOf('SET facebook_name')
    expect(fill).toBeGreaterThan(x.indexOf('INSERT INTO public.crm_channel_links'))
    expect(fill).toBeLessThan(x.indexOf('INSERT INTO public.crm_messages'))
    expect(fill).toBeGreaterThan(x.indexOf('pg_advisory_xact_lock'))
  })
})

describe('migration 049 keeps the 047 behaviour', () => {
  it('differs from 047 only by the facebook_name additions', () => {
    const strip = (t: string) =>
      t
        .replace(/  v_is_fb\s+boolean;\n/, '')
        .replace(/  -- On Messenger[\s\S]*?v_name IS NOT NULL;\n\n/, '')
        .replace(' facebook_name,', '')
        .replace(/        CASE WHEN v_is_fb THEN left\(v_name, 200\) END,\n/, '')
        .replace(/  -- Facebook name:[\s\S]*?END IF;\n\n/, '')
    expect(strip(b())).toBe(fnOf(sql047))
  })
  it('still has sent_by validation, relabel, dedupe, advisory lock, stamps', () => {
    const x = b()
    expect(x).toMatch(/role IN \('admin', 'sales'\)/)
    expect(x).toMatch(/direction <> 'out' OR [a-z]+\.sender_type <> 'user'/)
    expect(x).toMatch(/DISTINCT ON \(m\.external_id\)/)
    expect(x).toMatch(/WHERE crm_messages\.sent_by IS NULL AND EXCLUDED\.sent_by IS NOT NULL/)
    expect(x).toMatch(/RETURNING \(xmax = 0\) AS is_new/)
    expect(x).toMatch(/pg_advisory_xact_lock\(hashtext\('chatbotx:'/)
    expect(x).toMatch(/last_contacted_at\s*=\s*GREATEST\(pr\.last_contacted_at, v_human\)/)
    expect((x.match(/LEAST\(m\.sent_at, now\(\)\)/g) ?? []).length).toBe(3)
  })
})
