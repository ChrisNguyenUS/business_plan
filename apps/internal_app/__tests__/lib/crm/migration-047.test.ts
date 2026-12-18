// apps/internal_app/__tests__/lib/crm/migration-047.test.ts
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

const sql = readFileSync(join(__dirname, '../../../supabase/migrations/047_crm_chat_contact.sql'), 'utf8')

/** Text of one CREATE [OR REPLACE] FUNCTION, from its header to the end of its body. */
function fn(name: string): string {
  const m = new RegExp(`CREATE OR REPLACE FUNCTION public\\.${name}\\(`).exec(sql)
  if (!m) throw new Error(`function ${name} not in 047 as CREATE OR REPLACE`)
  return sql.slice(m.index, sql.indexOf('$$;', m.index))
}

/** Every statement of the migration (split on ';', comments stripped). */
const statements = sql
  .split(';')
  .map((x) => x.replace(/--.*$/gm, '').trim())
  .filter(Boolean)

describe('migration 047 safety', () => {
  it('runs in one transaction', () => {
    expect(sql.trimStart().replace(/^(--.*\n|\s*\n)*/, '')).toMatch(/^BEGIN;/)
    expect(sql.trim().endsWith('COMMIT;')).toBe(true)
  })
  it('has no DROP anywhere (the MCP tool rejects it) and never auth.role()', () => {
    expect(sql).not.toMatch(/\bDROP\b/i)
    expect(sql).not.toMatch(/auth\.role\(\)/)
  })
  it('header lists the changes and names 048 as next', () => {
    const header = sql.slice(0, sql.indexOf('BEGIN;'))
    expect(header).toMatch(/sent_by/)
    expect(header).toMatch(/crm_touch_last_contacted/)
    expect(header).toMatch(/crm_ingest_chat/)
    expect(header).toMatch(/crm_move_channel_link/)
    expect(header).toMatch(/048/)
  })
})

describe('migration 047 crm_messages.sent_by', () => {
  it('adds a nullable profile reference with an index, and no new grants on crm_messages', () => {
    expect(sql).toMatch(/ALTER TABLE public\.crm_messages\s+ADD COLUMN sent_by uuid REFERENCES public\.profiles\(id\) ON DELETE SET NULL/)
    expect(sql).toMatch(/CREATE INDEX [a-z_]+ ON public\.crm_messages \(sent_by\)/)
    expect(statements.filter((x) => /^GRANT\b/i.test(x) && /crm_messages/.test(x))).toEqual([])
  })
})

describe('migration 047 crm_touch_last_contacted', () => {
  const b = () => fn('crm_touch_last_contacted')
  it('is a pinned definer with no execute for anyone', () => {
    expect(b()).toMatch(/SECURITY DEFINER SET search_path = public/)
    expect(sql).toMatch(/REVOKE EXECUTE ON FUNCTION public\.crm_touch_last_contacted\(\) FROM PUBLIC, anon, authenticated;/)
  })
  it('uses the greatest of hand-logged contact and the human chat reply', () => {
    expect(b()).toMatch(/outcome IN \('reached', 'refused'\)/)
    expect(b()).toMatch(/last_contacted_at\s*=\s*GREATEST\(s\.reached_at, p\.last_human_reply_at\)/)
    expect(b()).toMatch(/last_attempt_at\s*=\s*s\.attempt_at/)
  })
})

describe('migration 047 crm_ingest_chat', () => {
  const b = () => fn('crm_ingest_chat')
  it('keeps the signature and is a pinned definer for service_role only', () => {
    expect(sql).toMatch(/CREATE OR REPLACE FUNCTION public\.crm_ingest_chat\(p jsonb\)\s+RETURNS jsonb/)
    expect(b()).toMatch(/SECURITY DEFINER SET search_path = public/)
    expect(sql).toMatch(/REVOKE EXECUTE ON FUNCTION public\.crm_ingest_chat\(jsonb\) FROM PUBLIC, anon, authenticated;/)
    expect(sql).toMatch(/GRANT EXECUTE ON FUNCTION public\.crm_ingest_chat\(jsonb\) TO service_role;/)
    for (const g of statements.filter((x) => /^GRANT\b/i.test(x) && /crm_ingest_chat/.test(x))) {
      expect(g).not.toMatch(/\b(authenticated|anon|PUBLIC)\b/)
    }
  })
  it('reads sent_by per message and validates it', () => {
    const x = b()
    expect(x).toMatch(/sent_by\s+uuid/)
    expect(x).toMatch(/pr2?\.role IN \('admin', 'sales'\)|role IN \('admin', 'sales'\)/)
    expect(x).toMatch(/FROM public\.profiles/)
    expect(x).toMatch(/direction <> 'out' OR [a-z]+\.sender_type <> 'user'/)
    expect(x).toMatch(/crm_ingest_invalid/)
    expect(x).toMatch(/ERRCODE = 'check_violation'/)
    expect(x).not.toMatch(/auth\.role\(\)/)
  })
  it('relabels a message sync stored first as api, de-duplicates the batch, counts only new rows', () => {
    const x = b()
    expect(x).toMatch(/ON CONFLICT \(provider, external_message_id\) DO UPDATE/)
    expect(x).toMatch(/sent_by\s*=\s*EXCLUDED\.sent_by/)
    expect(x).toMatch(/sender_type\s*=\s*'user'/)
    expect(x).toMatch(/WHERE crm_messages\.sent_by IS NULL AND EXCLUDED\.sent_by IS NOT NULL/)
    expect(x).toMatch(/DISTINCT ON \(m\.external_id\)/)
    expect(x).toMatch(/RETURNING \(xmax = 0\) AS is_new/)
    expect(x).toMatch(/count\(\*\) FILTER \(WHERE is_new\)/)
    expect(x).not.toMatch(/GET DIAGNOSTICS/)
  })
  it('raises last_contacted_at from human replies only, forward only, and fires when it is behind', () => {
    const x = b()
    expect(x).toMatch(/last_contacted_at\s*=\s*GREATEST\(pr\.last_contacted_at, v_human\)/)
    expect(x).toMatch(/v_human IS NOT NULL AND \(pr\.last_contacted_at\s+IS NULL OR v_human > pr\.last_contacted_at\)/)
    expect(x).toMatch(/m\.direction = 'out' AND m\.sender_type = 'user'/)
    expect((x.match(/last_contacted_at\s*=/g) ?? []).length).toBe(1)
  })
  it('keeps the 046 behaviour: lock, idempotent insert, matching, clamp, validation', () => {
    const x = b()
    expect(x).toMatch(/pg_advisory_xact_lock\(hashtext\('chatbotx:'/)
    expect(x).toMatch(/stage <> 'lost'/)
    expect(x).toMatch(/char_length\(v_digits\) >= 9/)
    expect(x).toMatch(/right\(pr\.phone_normalized, 9\) = right\(v_digits, 9\)/)
    expect(x).toMatch(/lower\(btrim\(pr\.email\)\) = lower\(v_email\)/)
    expect(x).toMatch(/v_link_id IS NULL AND jsonb_array_length\(p -> 'messages'\) = 0/)
    expect(x).toMatch(/jsonb_array_length\(p -> 'messages'\) > 500/)
    expect(x).toMatch(/last_inbound_at\s*=\s*GREATEST\(pr\.last_inbound_at, v_in\)/)
    expect(x).toMatch(/last_outbound_at\s*=\s*GREATEST\(pr\.last_outbound_at, v_out\)/)
    expect(x).toMatch(/last_human_reply_at\s*=\s*GREATEST\(pr\.last_human_reply_at, v_human\)/)
    expect((x.match(/LEAST\(m\.sent_at, now\(\)\)/g) ?? []).length).toBe(3)
    expect((x.match(/crm_ingest_invalid/g) ?? []).length).toBeGreaterThanOrEqual(6)
    const ins = /INSERT INTO public\.crm_prospects\s*\(([^)]*)\)\s*VALUES\s*\(([\s\S]*?)\)\s*RETURNING/.exec(x)
    expect(ins).not.toBeNull()
    expect(ins![1]).not.toMatch(/owner_id/)
  })
})

describe('migration 047 crm_move_channel_link', () => {
  const b = () => fn('crm_move_channel_link')
  it('stays an admin-guarded pinned definer with the 046 grants', () => {
    expect(b()).toMatch(/SECURITY DEFINER SET search_path = public/)
    expect(b()).toMatch(/NOT public\.is_admin\(\)/)
    expect(b()).toMatch(/crm_admin_only' USING ERRCODE = 'insufficient_privilege'/)
    expect(b()).toMatch(/crm_not_found' USING ERRCODE = 'no_data_found'/)
    expect(b()).toMatch(/UPDATE public\.crm_channel_links SET prospect_id = p_prospect_id WHERE id = p_link_id/)
    expect(sql).toMatch(/REVOKE EXECUTE ON FUNCTION public\.crm_move_channel_link\(uuid, uuid\) FROM PUBLIC, anon;/)
    expect(sql).toMatch(/GRANT EXECUTE ON FUNCTION public\.crm_move_channel_link\(uuid, uuid\) TO authenticated;/)
  })
  it('recomputes the three stamps and last_contacted_at from interactions plus human replies', () => {
    const x = b()
    expect(x).toMatch(/v_old_prospect, p_prospect_id/)
    expect((x.match(/LEAST\(m\.sent_at, now\(\)\)/g) ?? []).length).toBe(3)
    expect(x).toMatch(/last_inbound_at\s*=\s*s\.in_at/)
    expect(x).toMatch(/last_outbound_at\s*=\s*s\.out_at/)
    expect(x).toMatch(/last_human_reply_at\s*=\s*s\.human_at/)
    expect(x).toMatch(/FROM public\.crm_interactions/)
    expect(x).toMatch(/outcome IN \('reached', 'refused'\)/)
    expect(x).toMatch(/last_contacted_at\s*=\s*GREATEST\(s\.reached_at, s\.human_at\)/)
  })
})
