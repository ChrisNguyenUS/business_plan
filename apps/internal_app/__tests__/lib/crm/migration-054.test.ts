// apps/internal_app/__tests__/lib/crm/migration-054.test.ts
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

const dir = join(__dirname, '../../../supabase/migrations')
const sql = readFileSync(join(dir, '054_crm_chat_contact_names.sql'), 'utf8')
const sql049 = readFileSync(join(dir, '049_crm_chat_facebook_name.sql'), 'utf8')

function fn(src: string, name: string): string {
  const m = new RegExp(`CREATE OR REPLACE FUNCTION public\\.${name}\\(`).exec(src)
  if (!m) throw new Error(`${name} not found`)
  return src.slice(m.index, src.indexOf('$$;', m.index))
}
const apply = () => fn(sql, 'crm_apply_chat_contact')
const ingest = () => fn(sql, 'crm_ingest_chat')
const refresh = () => fn(sql, 'crm_refresh_chat_contact')

const statements = sql
  .split(';')
  .map((x) => x.replace(/--.*$/gm, '').trim())
  .filter(Boolean)

describe('migration 054 safety', () => {
  it('runs in one transaction, no DROP, no auth.role()', () => {
    expect(sql.trimStart().replace(/^(--.*\n|\s*\n)*/, '')).toMatch(/^BEGIN;/)
    expect(sql.trim().endsWith('COMMIT;')).toBe(true)
    expect(sql).not.toMatch(/\bDROP\b/i)
    expect(sql).not.toMatch(/auth\.role\(\)/)
  })
  it('header names 049 and 055 as next', () => {
    const header = sql.slice(0, sql.indexOf('BEGIN;'))
    expect(header).toMatch(/049/)
    expect(header).toMatch(/055/)
  })
  it('adds name_checked_at idempotently', () => {
    expect(sql).toMatch(/ALTER TABLE public\.crm_channel_links ADD COLUMN IF NOT EXISTS name_checked_at timestamptz;/)
  })
})

describe('migration 054 grants', () => {
  it('helper is not a definer and is revoked from everyone', () => {
    expect(apply()).not.toMatch(/SECURITY DEFINER/)
    expect(sql).toMatch(
      /REVOKE EXECUTE ON FUNCTION public\.crm_apply_chat_contact\(uuid, text, text, text, boolean\) FROM PUBLIC, anon, authenticated, service_role;/,
    )
  })
  it('ingest and refresh are pinned definers for service_role only', () => {
    for (const [body, name] of [[ingest(), 'crm_ingest_chat'], [refresh(), 'crm_refresh_chat_contact']] as const) {
      expect(body).toMatch(/SECURITY DEFINER SET search_path = public/)
      expect(sql).toMatch(new RegExp(`REVOKE EXECUTE ON FUNCTION public\\.${name}\\(jsonb\\) FROM PUBLIC, anon, authenticated;`))
      expect(sql).toMatch(new RegExp(`GRANT EXECUTE ON FUNCTION public\\.${name}\\(jsonb\\) TO service_role;`))
    }
    for (const g of statements.filter((x) => /^GRANT\b/i.test(x))) {
      expect(g).not.toMatch(/\b(authenticated|anon|PUBLIC)\b/)
    }
  })
})

describe('migration 054 name rules', () => {
  it('full_name follows ChatbotX only while blank, the placeholder, or the last ChatbotX name', () => {
    const x = apply()
    expect(x).toMatch(/btrim\(COALESCE\(pr\.full_name, ''\)\) = ''/)
    expect(x).toMatch(/pr\.full_name = 'Khách ChatbotX'/)
    expect(x).toMatch(/v_old IS NOT NULL AND pr\.full_name = v_old/)
  })
  it('facebook_name only on Facebook, while blank or the last ChatbotX name', () => {
    expect(apply()).toMatch(/IF p_is_fb AND \(btrim\(COALESCE\(pr\.facebook_name, ''\)\) = ''\s+OR \(v_old IS NOT NULL AND pr\.facebook_name = v_old\)\)/)
  })
  it('phone and email are only filled when empty', () => {
    expect(apply()).toMatch(/v_phone IS NOT NULL AND btrim\(COALESCE\(pr\.phone, ''\)\) = ''/)
    expect(apply()).toMatch(/v_email IS NOT NULL AND btrim\(COALESCE\(pr\.email, ''\)\) = ''/)
  })
  it('writes the prospect only when something changed (one edit-log row per real change)', () => {
    expect(apply()).toMatch(/IF n_full IS DISTINCT FROM pr\.full_name OR n_fb IS DISTINCT FROM pr\.facebook_name\s+OR n_phone IS DISTINCT FROM pr\.phone OR n_email IS DISTINCT FROM pr\.email THEN/)
  })
  it('refresh takes the ingest lock and always stamps name_checked_at', () => {
    expect(refresh()).toMatch(/pg_advisory_xact_lock\(hashtext\('chatbotx:' \|\| v_contact_id\)\)/)
    expect(refresh()).toMatch(/SET name_checked_at = now\(\)/)
  })
})

describe('migration 054 keeps the 049 ingest behaviour', () => {
  it('differs from 049 only by swapping the facebook_name fill for the helper call', () => {
    const strip049 = fn(sql049, 'crm_ingest_chat').replace(/  -- Facebook name:[\s\S]*?END IF;\n\n/, '')
    const strip054 = ingest().replace(/  -- Name, Facebook name, phone, email[\s\S]*?v_is_fb\);\n\n/, '')
    expect(strip054).toBe(strip049)
  })
})
