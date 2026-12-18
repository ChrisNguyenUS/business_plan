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

/** Every statement of the migration (split on ';', comments stripped), so multi-line GRANTs are seen whole. */
const statements = sql
  .split(';')
  .map((x) => x.replace(/--.*$/gm, '').trim())
  .filter(Boolean)
const grants = (table: string) =>
  statements.filter((x) => /^GRANT\b/i.test(x) && new RegExp(`ON TABLE public\\.${table}\\b`).test(x))

const list = (re: RegExp) => re.exec(sql)?.[1].split(',').map((s) => s.trim().replace(/^'|'$/g, ''))

describe('migration 046 crm_messages', () => {
  it('is closed by default: RLS, revoke all, service_role, only SELECT + DELETE for people', () => {
    expect(sql).toMatch(/CREATE TABLE public\.crm_messages/)
    expect(sql).toMatch(/ALTER TABLE public\.crm_messages\s+ENABLE ROW LEVEL SECURITY;/)
    expect(sql).toMatch(/REVOKE ALL ON TABLE public\.crm_messages FROM PUBLIC, anon, authenticated;/)
    expect(sql).toMatch(/GRANT ALL ON TABLE public\.crm_messages TO service_role;/)
    expect(sql).toMatch(/GRANT SELECT, DELETE ON TABLE public\.crm_messages TO authenticated;/)
    for (const g of grants('crm_messages').filter((x) => /TO authenticated/.test(x))) {
      expect(g.replace(/\s+/g, ' ')).toBe('GRANT SELECT, DELETE ON TABLE public.crm_messages TO authenticated')
    }
    expect(statements.filter((x) => /^GRANT\b/i.test(x) && /\banon\b/.test(x))).toEqual([])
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
    expect(sql).toMatch(/ALTER TABLE public\.crm_chat_sync_state\s+ENABLE ROW LEVEL SECURITY;/)
    expect(sql).toMatch(/REVOKE ALL ON TABLE public\.crm_chat_sync_state FROM PUBLIC, anon, authenticated;/)
    expect(sql).toMatch(/GRANT ALL ON TABLE public\.crm_chat_sync_state TO service_role;/)
    for (const g of grants('crm_chat_sync_state').filter((x) => /TO authenticated/.test(x))) {
      expect(g.replace(/\s+/g, ' ')).toBe('GRANT SELECT ON TABLE public.crm_chat_sync_state TO authenticated')
    }
  })
})

describe('migration 046 prospect columns', () => {
  it('adds the two system timestamps and never grants them to people', () => {
    expect(sql).toMatch(/ADD COLUMN last_outbound_at\s+timestamptz/)
    expect(sql).toMatch(/ADD COLUMN last_human_reply_at timestamptz/)
    for (const g of statements.filter((x) => /^GRANT\b/i.test(x))) {
      expect(g).not.toMatch(/last_outbound_at|last_human_reply_at/)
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
  it('no statement lets authenticated or anon execute it', () => {
    for (const g of statements.filter((x) => /^GRANT\b/i.test(x) && /crm_ingest_chat/.test(x))) {
      expect(g).not.toMatch(/\b(authenticated|anon|PUBLIC)\b/)
    }
  })
  it('creates prospects as unowned chatbotx/new, and matches 9 trailing phone digits', () => {
    const b = body()
    const ins = /INSERT INTO public\.crm_prospects\s*\(([^)]*)\)\s*VALUES\s*\(([\s\S]*?)\)\s*RETURNING/.exec(b)
    expect(ins).not.toBeNull()
    expect(ins![1]).not.toMatch(/owner_id/)
    expect(ins![2]).toMatch(/'chatbotx'/)
    expect(ins![2]).toMatch(/'new'/)
    expect(b).toMatch(/hashtext\('chatbotx:'/)
    expect((b.match(/stage <> 'lost'/g) ?? []).length).toBeGreaterThanOrEqual(2)
    expect(b).toMatch(/char_length\(v_digits\) >= 9/)
    expect(b).toMatch(/pr\.phone_normalized IS NOT NULL/)
    expect(b).toMatch(/right\(pr\.phone_normalized, 9\) = right\(v_digits, 9\)/)
  })
  it('stamps only move forward, ignore future dates, and human = outbound by a user', () => {
    const b = body()
    expect(b).toMatch(/last_inbound_at\s*=\s*GREATEST\(pr\.last_inbound_at, v_in\)/)
    expect(b).toMatch(/last_outbound_at\s*=\s*GREATEST\(pr\.last_outbound_at, v_out\)/)
    expect(b).toMatch(/last_human_reply_at\s*=\s*GREATEST\(pr\.last_human_reply_at, v_human\)/)
    expect((b.match(/LEAST\(m\.sent_at, now\(\)\)/g) ?? []).length).toBe(3)
    expect(b).toMatch(/m\.direction = 'out' AND m\.sender_type = 'user'/)
  })
  it('validates the payload with nested checks and returns early on an empty new conversation', () => {
    const b = body()
    expect(b).toMatch(/jsonb_typeof\(p -> 'messages'\) IS DISTINCT FROM 'array' THEN[\s\S]*?ELSE[\s\S]*?jsonb_array_length\(p -> 'messages'\) > 500/)
    expect(b).toMatch(/\^\[a-z_\]\{1,40\}\$/)
    expect(b).toMatch(/v_link_id IS NULL AND jsonb_array_length\(p -> 'messages'\) = 0/)
    expect((b.match(/crm_ingest_invalid/g) ?? []).length).toBeGreaterThanOrEqual(4)
    expect(b).toMatch(/ERRCODE = 'check_violation'/)
  })
  it('never touches last_contacted_at (that stays a human conversation)', () => {
    expect(body()).not.toMatch(/last_contacted_at/)
  })
})

describe('migration 046 crm_move_channel_link', () => {
  const body = () => fn('crm_move_channel_link')
  it('is an admin-only pinned definer callable by authenticated only', () => {
    expect(sql).toMatch(/CREATE FUNCTION public\.crm_move_channel_link\(p_link_id uuid, p_prospect_id uuid\)\s+RETURNS void/)
    const b = body()
    expect(b).toMatch(/SECURITY DEFINER SET search_path = public/)
    expect(b).toMatch(/public\.is_admin\(\)/)
    expect(b).toMatch(/crm_admin_only' USING ERRCODE = 'insufficient_privilege'/)
    expect(b).toMatch(/crm_not_found' USING ERRCODE = 'no_data_found'/)
    expect(b).toMatch(/UPDATE public\.crm_channel_links SET prospect_id = p_prospect_id WHERE id = p_link_id/)
    expect(sql).toMatch(/REVOKE EXECUTE ON FUNCTION public\.crm_move_channel_link\(uuid, uuid\) FROM PUBLIC, anon;/)
    expect(sql).toMatch(/GRANT EXECUTE ON FUNCTION public\.crm_move_channel_link\(uuid, uuid\) TO authenticated;/)
  })
  it('recomputes all three stamps for both prospects from every link', () => {
    const b = body()
    expect(b).toMatch(/v_old_prospect, p_prospect_id/)
    expect((b.match(/LEAST\(m\.sent_at, now\(\)\)/g) ?? []).length).toBe(3)
    expect(b).toMatch(/last_inbound_at\s*=\s*s\.in_at/)
    expect(b).toMatch(/last_outbound_at\s*=\s*s\.out_at/)
    expect(b).toMatch(/last_human_reply_at\s*=\s*s\.human_at/)
    expect(b).not.toMatch(/last_contacted_at/)
  })
})

describe('migration 046 safety', () => {
  it('runs in one transaction', () => {
    expect(sql.trimStart().replace(/^(--.*\n|\s*\n)*/, '')).toMatch(/^BEGIN;/)
    expect(sql.trim().endsWith('COMMIT;')).toBe(true)
  })
})
