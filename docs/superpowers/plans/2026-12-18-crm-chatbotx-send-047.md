# Plan: migration 047 — send from CRM + human chat replies count as contact

Design: `docs/crm/chatbotx-sync-design.md` (§1 table rows marked "owner 2026-12-18", §5, §5b).
Branch: `claude/crm-chatbotx-send`. Migration dir: `apps/internal_app/supabase/migrations/`.
Read first: `046_crm_chatbotx_sync.sql` (whole), `041_crm_activity.sql` lines 85–115 (current
`crm_touch_last_contacted`), `__tests__/lib/crm/migration-046.test.ts` (test style to copy).

## Rule (owner decision 2026-12-18)

`crm_prospects.last_contacted_at = GREATEST(newest crm_interactions.occurred_at with outcome IN ('reached','refused'), crm_prospects.last_human_reply_at)`.
GREATEST ignores NULLs in Postgres, so either side may be NULL. Customer messages, bot messages and
`sender_type = 'api'` messages never count. `last_attempt_at` is unchanged (interactions only).

## Task 1 — tests first: `apps/internal_app/__tests__/lib/crm/migration-047.test.ts`

Same regex/statement-split style as migration-046.test.ts. Assert:
1. Runs in `BEGIN; … COMMIT;`, contains no `DROP` (the MCP tool rejects that word), no `auth.role()`.
2. `ALTER TABLE public.crm_messages ADD COLUMN sent_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL`, plus an index on `sent_by`.
   No new GRANT to authenticated on crm_messages (still SELECT, DELETE only from 046).
3. `crm_touch_last_contacted` is `CREATE OR REPLACE`, SECURITY DEFINER, `SET search_path = public`, keeps
   `outcome IN ('reached', 'refused')`, and sets `last_contacted_at = GREATEST(s.reached_at, p.last_human_reply_at)`;
   EXECUTE revoked FROM PUBLIC, anon, authenticated.
4. `crm_ingest_chat(p jsonb)` is `CREATE OR REPLACE` with the same signature, SECURITY DEFINER, search_path set,
   EXECUTE revoked FROM PUBLIC, anon, authenticated and granted to service_role only. Body:
   - reads a per-message `sent_by uuid` from `jsonb_to_recordset`;
   - raises `crm_ingest_invalid` (check_violation) if any non-null `sent_by` is not a profile with role admin/sales,
     or if a message has `sent_by` but is not `direction = 'out'` and `sender_type = 'user'`;
   - `ON CONFLICT (provider, external_message_id) DO UPDATE SET sent_by = EXCLUDED.sent_by, sender_type = 'user'
     WHERE crm_messages.sent_by IS NULL AND EXCLUDED.sent_by IS NOT NULL` (sync stored the CRM send first as `api`);
     `inserted` in the result still counts only new rows (use `RETURNING (xmax = 0)` or equivalent; document it);
   - the stamp UPDATE also sets `last_contacted_at = GREATEST(pr.last_contacted_at, v_human)` and its WHERE also
     fires when `v_human` is newer than `last_contacted_at`;
   - everything else identical to 046 (validation, lock, link lookup, 9-digit phone match, email match, prospect
     creation, LEAST(sent_at, now()) clamp, never touching last_contacted_at from 'in' / bot / api messages).
5. `crm_move_channel_link` is `CREATE OR REPLACE`, still admin-guarded, and its recompute also sets
   `last_contacted_at = GREATEST(<reached/refused max from crm_interactions for that prospect>, <new human_at>)`.
   Grants unchanged from 046.
6. Header comment lists every change and says next migration is 048.

Run `cd apps/internal_app && npx jest __tests__/lib/crm` → new tests fail (RED).

## Task 2 — `047_crm_chat_contact.sql`

Write the migration so Task 1 passes. Copy 046's `crm_ingest_chat` body and change only what Task 1 lists.
Keep comments short and in English. Run the crm tests → all green, then `npx tsc --noEmit` is not needed (SQL only).

## Task 3 (controller, not the implementer)

Opus review → fixes → rollback dry-run script for the owner (SQL editor) covering: CRM send with sent_by bumps
last_contacted_at; bot/api/in messages do not; sync-first-then-CRM-send relabels the row; ghi tay reached older
than chat keeps chat date; deleting that interaction recomputes with GREATEST; role matrix unchanged.
Then owner applies, verify, ROADMAP (next 048), merge + push on owner's word.
