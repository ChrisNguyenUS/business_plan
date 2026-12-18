// apps/internal_app/__tests__/lib/crm/migration-046.test.ts
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

const sql = readFileSync(join(__dirname, '../../../supabase/migrations/046_crm_chatbotx_sync.sql'), 'utf8')

/** Text of one CREATE [OR REPLACE] FUNCTION, from its header to the end of its body. */
function fn(name: string): string {
  const m = new RegExp(`CREATE (?:OR REPLACE )?FUNCTION public\\.${name}\\(`).exec(sql)
  if (!m) throw new Error(`function ${name} not in 046`)
  return sql.slice(m.index, sql.indexOf('$$;', m.index))
}

const list = (re: RegExp) => re.exec(sql)?.[1].split(',').map((s) => s.trim().replace(/^'|'$/g, ''))

describe('migration 046 crm_messages', () => {
  it('is closed by default: RLS, revoke all, service_role, only SELECT + DELETE for people', () => {
    expect(sql).toMatch(/CREATE TABLE public\.crm_messages/)
    expect(sql).toMatch(/ALTER TABLE public\.crm_messages\s+ENABLE ROW LEVEL SECURITY;/)
    expect(sql).toMatch(/REVOKE ALL ON TABLE public\.crm_messages FROM PUBLIC, anon, authenticated;/)
    expect(sql).toMatch(/GRANT ALL ON TABLE public\.crm_messages TO service_role;/)
    expect(sql).toMatch(/GRANT SELECT, DELETE ON TABLE public\.crm_messages TO authenticated;/)
    for (const line of sql.split('\n').filter((l) => /^\s*GRANT/.test(l) && /crm_messages/.test(l))) {
      expect(line).not.toMatch(/INSERT|UPDATE/)
    }
  })
  it('reads for CRM users, deletes for admin, never auth.role()', () => {
    expect(sql).toMatch(/CREATE POLICY "crm_messages crm read" ON public\.crm_messages\s+FOR SELECT TO authenticated USING \(\(SELECT public\.is_crm_user\(\)\)\)/)
    expect(sql).toMatch(/CREATE POLICY "crm_messages admin delete" ON public\.crm_messages\s+FOR DELETE TO authenticated USING \(\(SELECT public\.is_admin\(\)\)\)/)
    expect(sql).not.toMatch(/auth\.role\(\)/)
  })
  it('is unique per provider message, follows the link, and knows its directions and senders', () => {
    expect(sql).toMatch(/CONSTRAINT crm_messages_provider_external_key UNIQUE \(provider, external_message_id\)/)
    expect(sql).toMatch(/channel_link_id\s+uuid NOT NULL REFERENCES public\.crm_channel_links\(id\) ON DELETE CASCADE/)
    expect(list(/direction\s+text NOT NULL CHECK \(direction IN \(([^)]*)\)\)/)).toEqual(['in', 'out'])
    expect(list(/sender_type\s+text NOT NULL CHECK \(sender_type IN \(([^)]*)\)\)/)).toEqual(['contact', 'bot', 'user', 'api', 'system'])
  })
})

describe('migration 046 crm_chat_sync_state', () => {
  it('is a single admin-readable row that only service_role writes', () => {
    expect(sql).toMatch(/CHECK \(id = 1\)/)
    expect(sql).toMatch(/INSERT INTO public\.crm_chat_sync_state \(id\) VALUES \(1\);/)
    expect(sql).toMatch(/CREATE POLICY "crm_chat_sync_state admin read" ON public\.crm_chat_sync_state\s+FOR SELECT TO authenticated USING \(\(SELECT public\.is_admin\(\)\)\)/)
    expect(sql).toMatch(/GRANT SELECT ON TABLE public\.crm_chat_sync_state TO authenticated;/)
    for (const line of sql.split('\n').filter((l) => /^\s*GRANT/.test(l) && /crm_chat_sync_state/.test(l) && /TO authenticated/.test(l))) {
      expect(line).not.toMatch(/INSERT|UPDATE|DELETE|ALL/)
    }
  })
})

describe('migration 046 prospect columns', () => {
  it('adds the two system timestamps and never grants them to people', () => {
    expect(sql).toMatch(/ADD COLUMN last_outbound_at\s+timestamptz/)
    expect(sql).toMatch(/ADD COLUMN last_human_reply_at timestamptz/)
    for (const line of sql.split('\n').filter((l) => /^\s*GRANT/.test(l))) {
      expect(line).not.toMatch(/last_outbound_at|last_human_reply_at/)
    }
  })
})

describe('migration 046 crm_ingest_chat', () => {
  const body = () => fn('crm_ingest_chat')
  it('is a pinned definer that only service_role can call', () => {
    expect(sql).toMatch(/CREATE FUNCTION public\.crm_ingest_chat\(p jsonb\)/)
    expect(body()).toMatch(/SECURITY DEFINER SET search_path = public/)
    expect(sql).toMatch(/REVOKE EXECUTE ON FUNCTION public\.crm_ingest_chat\(jsonb\) FROM PUBLIC, anon, authenticated;/)
    expect(sql).toMatch(/GRANT EXECUTE ON FUNCTION public\.crm_ingest_chat\(jsonb\) TO service_role;/)
  })
  it('serialises per contact, is idempotent, validates, and skips lost prospects', () => {
    const b = body()
    expect(b).toMatch(/pg_advisory_xact_lock/)
    expect(b).toMatch(/ON CONFLICT \(provider, external_message_id\) DO NOTHING/)
    expect(b).toMatch(/'chatbotx'/)
    expect(b).toMatch(/stage <> 'lost'/)
    expect(b).toMatch(/crm_ingest_invalid/)
  })
  it('never touches last_contacted_at (that stays a human conversation)', () => {
    expect(body()).not.toMatch(/last_contacted_at/)
  })
})

describe('migration 046 safety', () => {
  it('runs in one transaction', () => {
    expect(sql.trimStart().replace(/^(--.*\n|\s*\n)*/, '')).toMatch(/^BEGIN;/)
    expect(sql.trim().endsWith('COMMIT;')).toBe(true)
  })
})
