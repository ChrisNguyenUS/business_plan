-- 051_crm_chat_send_failed.sql
--
-- Manna CRM x ChatbotX step D2: mark a CRM send the channel finally rejected.
-- Design: docs/crm/chatbotx-sync-design.md §5b. Builds on 046/047/049. Next migration is 052.
-- Owner runs this in the SQL editor (after the rollback dry-run).
--
-- ChatbotX deletes a message the channel rejects, so GET .../messages/{id} then answers 404
-- (or returns deletedAt). The sync function (service role) calls crm_mark_send_failed for it.
--
-- Changes:
--   crm_messages.delivery_failed_at   new nullable column; no new grants (read policy unchanged)
--   crm_mark_send_failed(text)        SECURITY DEFINER, search_path = public; service_role only.
--                                     Only a CRM send (direction 'out' AND sent_by NOT NULL) that is
--                                     not yet marked is touched; returns true when a row changed.
--                                     Then recomputes that prospect's last_outbound_at,
--                                     last_human_reply_at and last_contacted_at from its remaining
--                                     non-failed messages, with the exact 047 formula
--                                     (crm_move_channel_link): last_contacted_at =
--                                     GREATEST(newest reached/refused interaction, last_human_reply_at).
--                                     last_inbound_at and last_attempt_at are not touched.
--                                     Takes the same advisory lock as crm_ingest_chat
--                                     (hashtext('chatbotx:' || contact external_id)).
--   crm_move_channel_link(uuid, uuid) CREATE OR REPLACE: the 047 definition unchanged (is_admin guard, same
--                                     grants) except last_outbound_at and last_human_reply_at skip failed sends.
--
-- crm_ingest_chat needs no change: its stamp UPDATE uses only the batch it receives, and sync never
-- gets a deleted message back, so a failed row cannot resurrect a stamp. If a failed row were ever
-- re-sent in a batch, the ON CONFLICT branch only touches rows with sent_by IS NULL, so it is ignored.

BEGIN;

ALTER TABLE public.crm_messages ADD COLUMN delivery_failed_at timestamptz;

CREATE OR REPLACE FUNCTION public.crm_mark_send_failed(p_external_message_id text)
RETURNS boolean
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_link_id     uuid;
  v_prospect_id uuid;
  v_contact_id  text;
BEGIN
  IF NULLIF(btrim(p_external_message_id), '') IS NULL THEN
    RETURN false;
  END IF;

  -- Find the owner of the row first (no write yet), so the lock comes before any change.
  SELECT m.channel_link_id, l.prospect_id, l.external_id
    INTO v_link_id, v_prospect_id, v_contact_id
    FROM public.crm_messages m
    JOIN public.crm_channel_links l ON l.id = m.channel_link_id
   WHERE m.provider = 'chatbotx' AND m.external_message_id = p_external_message_id;
  IF v_link_id IS NULL THEN
    RETURN false;
  END IF;

  -- Same lock as crm_ingest_chat: a sync batch for this contact cannot interleave.
  PERFORM pg_advisory_xact_lock(hashtext('chatbotx:' || v_contact_id));

  UPDATE public.crm_messages m
     SET delivery_failed_at = now()
   WHERE m.provider = 'chatbotx'
     AND m.external_message_id = p_external_message_id
     AND m.direction = 'out'
     AND m.sent_by IS NOT NULL
     AND m.delivery_failed_at IS NULL;
  IF NOT FOUND THEN
    RETURN false;
  END IF;

  -- The link may have moved while we waited for the lock: read the prospect again.
  SELECT l.prospect_id INTO v_prospect_id FROM public.crm_channel_links l WHERE l.id = v_link_id;

  UPDATE public.crm_prospects pr
     SET last_outbound_at    = s.out_at,
         last_human_reply_at = s.human_at,
         last_contacted_at   = GREATEST(s.reached_at, s.human_at)
    FROM (
      SELECT (SELECT max(LEAST(m.sent_at, now()))
                FROM public.crm_messages m
                JOIN public.crm_channel_links l ON l.id = m.channel_link_id
               WHERE l.prospect_id = v_prospect_id AND m.direction = 'out'
                 AND m.delivery_failed_at IS NULL) AS out_at,
             (SELECT max(LEAST(m.sent_at, now()))
                FROM public.crm_messages m
                JOIN public.crm_channel_links l ON l.id = m.channel_link_id
               WHERE l.prospect_id = v_prospect_id AND m.direction = 'out' AND m.sender_type = 'user'
                 AND m.delivery_failed_at IS NULL) AS human_at,
             (SELECT max(i.occurred_at)
                FROM public.crm_interactions i
               WHERE i.prospect_id = v_prospect_id AND i.outcome IN ('reached', 'refused')) AS reached_at
    ) s
   WHERE pr.id = v_prospect_id;

  RETURN true;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.crm_mark_send_failed(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.crm_mark_send_failed(text) TO service_role;

-- ── move a link (admin): 047 definition, outbound/human stamps skip failed sends ──
CREATE OR REPLACE FUNCTION public.crm_move_channel_link(p_link_id uuid, p_prospect_id uuid)
RETURNS void
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_old_prospect uuid;
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'crm_admin_only' USING ERRCODE = 'insufficient_privilege';
  END IF;

  SELECT l.prospect_id INTO v_old_prospect
    FROM public.crm_channel_links l
   WHERE l.id = p_link_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'crm_not_found' USING ERRCODE = 'no_data_found';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.crm_prospects pr WHERE pr.id = p_prospect_id) THEN
    RAISE EXCEPTION 'crm_not_found' USING ERRCODE = 'no_data_found';
  END IF;

  UPDATE public.crm_channel_links SET prospect_id = p_prospect_id WHERE id = p_link_id;

  UPDATE public.crm_prospects pr
     SET last_inbound_at     = s.in_at,
         last_outbound_at    = s.out_at,
         last_human_reply_at = s.human_at,
         last_contacted_at   = GREATEST(s.reached_at, s.human_at)
    FROM (
      SELECT t.id,
             (SELECT max(LEAST(m.sent_at, now()))
                FROM public.crm_messages m
                JOIN public.crm_channel_links l ON l.id = m.channel_link_id
               WHERE l.prospect_id = t.id AND m.direction = 'in') AS in_at,
             (SELECT max(LEAST(m.sent_at, now()))
                FROM public.crm_messages m
                JOIN public.crm_channel_links l ON l.id = m.channel_link_id
               WHERE l.prospect_id = t.id AND m.direction = 'out'
                 AND m.delivery_failed_at IS NULL) AS out_at,
             (SELECT max(LEAST(m.sent_at, now()))
                FROM public.crm_messages m
                JOIN public.crm_channel_links l ON l.id = m.channel_link_id
               WHERE l.prospect_id = t.id AND m.direction = 'out' AND m.sender_type = 'user'
                 AND m.delivery_failed_at IS NULL) AS human_at,
             (SELECT max(i.occurred_at)
                FROM public.crm_interactions i
               WHERE i.prospect_id = t.id AND i.outcome IN ('reached', 'refused')) AS reached_at
        FROM (SELECT DISTINCT x AS id FROM unnest(ARRAY[v_old_prospect, p_prospect_id]) AS x) t
       WHERE t.id IS NOT NULL
    ) s
   WHERE pr.id = s.id;
END;
$$;
-- is_admin() inside guards the call; authenticated may execute, anon and PUBLIC may not.
REVOKE EXECUTE ON FUNCTION public.crm_move_channel_link(uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.crm_move_channel_link(uuid, uuid) TO authenticated;

COMMIT;
