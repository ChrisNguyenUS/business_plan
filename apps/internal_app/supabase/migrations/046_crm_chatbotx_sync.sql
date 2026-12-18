-- 046_crm_chatbotx_sync.sql
--
-- Manna CRM x ChatbotX, step A: where the chat history lives.
-- Design: docs/crm/chatbotx-sync-design.md. Spec: docs/superpowers/specs/2026-12-14-eb3-sales-crm-design.md §4.3.
--
--   crm_prospects.last_outbound_at     newest message we sent (bot or human)       system column
--   crm_prospects.last_human_reply_at  newest message a person sent (sender 'user') system column
--   crm_messages                       one row per ChatbotX message, tied to the crm_channel_links
--                                      row (not the prospect): moving a link moves its history
--   crm_chat_sync_state                single row: cursor and backfill progress of the sync job
--   crm_ingest_chat(jsonb)             one conversation per call: find or create the prospect +
--                                      link, insert new messages (idempotent), raise the
--                                      last_inbound / last_outbound / last_human_reply stamps
--   crm_move_channel_link(link, prospect)  admin: re-point a link at another prospect and
--                                      recompute the stamps of both. The UI must use this RPC,
--                                      never delete + insert, to move a chatbotx link (delete
--                                      would cascade away the whole message history).
--
-- Access: CRM users (admin + sales) read messages, admin deletes; nobody but service_role
-- inserts or updates. crm_chat_sync_state is readable by admin only. crm_ingest_chat is
-- callable by service_role only (the Edge Function in step B).
-- last_contacted_at is NOT touched: it keeps meaning "a person talked to the customer"
-- (crm_interactions, 040). New table: REVOKE ALL FROM PUBLIC, anon, authenticated, then grant.

BEGIN;

-- ── prospect stamps ──────────────────────────────────────────────────────
-- Not in any GRANT to authenticated: only crm_ingest_chat (definer) writes them.
ALTER TABLE public.crm_prospects
  ADD COLUMN last_outbound_at    timestamptz,
  ADD COLUMN last_human_reply_at timestamptz;

-- ── messages ─────────────────────────────────────────────────────────────
CREATE TABLE public.crm_messages (
  id                        uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  channel_link_id           uuid NOT NULL REFERENCES public.crm_channel_links(id) ON DELETE CASCADE,
  provider                  text NOT NULL CHECK (provider IN ('chatbotx')),
  external_message_id       text NOT NULL CHECK (char_length(btrim(external_message_id)) BETWEEN 1 AND 200),
  external_conversation_id  text NOT NULL CHECK (char_length(btrim(external_conversation_id)) BETWEEN 1 AND 200),
  channel                   text NOT NULL CHECK (channel ~ '^[a-z_]{1,40}$'),
  direction                 text NOT NULL CHECK (direction IN ('in', 'out')),
  sender_type               text NOT NULL CHECK (sender_type IN ('contact', 'bot', 'user', 'api', 'system')),
  sender_external_id        text CHECK (sender_external_id IS NULL OR char_length(sender_external_id) <= 200),
  body                      text NOT NULL DEFAULT '' CHECK (char_length(body) <= 5000),
  attachments               jsonb NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(attachments) = 'array'),
  sent_at                   timestamptz NOT NULL,
  created_at                timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT crm_messages_provider_external_key UNIQUE (provider, external_message_id)
);

CREATE INDEX crm_messages_link_sent_idx    ON public.crm_messages (channel_link_id, sent_at DESC);
CREATE INDEX crm_messages_conversation_idx ON public.crm_messages (external_conversation_id);

ALTER TABLE public.crm_messages ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.crm_messages FROM PUBLIC, anon, authenticated;
GRANT ALL ON TABLE public.crm_messages TO service_role;
GRANT SELECT, DELETE ON TABLE public.crm_messages TO authenticated;

CREATE POLICY "crm_messages crm read" ON public.crm_messages
  FOR SELECT TO authenticated USING ((SELECT public.is_crm_user()));
CREATE POLICY "crm_messages admin delete" ON public.crm_messages
  FOR DELETE TO authenticated USING ((SELECT public.is_admin()));

-- ── sync state (one row) ─────────────────────────────────────────────────
CREATE TABLE public.crm_chat_sync_state (
  id               smallint PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  last_synced_at   timestamptz,
  backfill_before  timestamptz,
  backfill_done    boolean NOT NULL DEFAULT false,
  last_run_at      timestamptz,
  last_error       text CHECK (last_error IS NULL OR char_length(last_error) <= 2000),
  updated_at       timestamptz NOT NULL DEFAULT now()
);

INSERT INTO public.crm_chat_sync_state (id) VALUES (1);

ALTER TABLE public.crm_chat_sync_state ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.crm_chat_sync_state FROM PUBLIC, anon, authenticated;
GRANT ALL ON TABLE public.crm_chat_sync_state TO service_role;
GRANT SELECT ON TABLE public.crm_chat_sync_state TO authenticated;

CREATE POLICY "crm_chat_sync_state admin read" ON public.crm_chat_sync_state
  FOR SELECT TO authenticated USING ((SELECT public.is_admin()));

-- ── ingest ───────────────────────────────────────────────────────────────
-- One conversation per call. Definer + service_role only: crm_messages has no
-- insert grant for anyone else. No JWT here, so crm_guard_owner lets the new
-- prospect through with owner_id NULL (unclaimed, any sales user can claim it).
CREATE FUNCTION public.crm_ingest_chat(p jsonb)
RETURNS jsonb
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_contact_id  text := NULLIF(btrim(p -> 'contact' ->> 'external_id'), '');
  v_conv_id     text := NULLIF(btrim(p -> 'conversation' ->> 'external_id'), '');
  v_channel     text := p -> 'conversation' ->> 'channel';
  v_name        text := NULLIF(btrim(p -> 'contact' ->> 'name'), '');
  v_phone       text := NULLIF(btrim(p -> 'contact' ->> 'phone'), '');
  v_email       text := NULLIF(btrim(p -> 'contact' ->> 'email'), '');
  v_page        text := NULLIF(btrim(p -> 'contact' ->> 'page_name'), '');
  v_digits      text;
  v_link_id     uuid;
  v_prospect_id uuid;
  v_created     boolean := false;
  v_inserted    integer := 0;
  v_in          timestamptz;
  v_out         timestamptz;
  v_human       timestamptz;
BEGIN
  IF v_contact_id IS NULL THEN
    RAISE EXCEPTION 'crm_ingest_invalid' USING ERRCODE = 'check_violation';
  END IF;
  IF v_conv_id IS NULL THEN
    RAISE EXCEPTION 'crm_ingest_invalid' USING ERRCODE = 'check_violation';
  END IF;
  IF v_channel IS NULL THEN
    RAISE EXCEPTION 'crm_ingest_invalid' USING ERRCODE = 'check_violation';
  ELSE
    IF v_channel !~ '^[a-z_]{1,40}$' THEN
      RAISE EXCEPTION 'crm_ingest_invalid' USING ERRCODE = 'check_violation';
    END IF;
  END IF;
  IF jsonb_typeof(p -> 'messages') IS DISTINCT FROM 'array' THEN
    RAISE EXCEPTION 'crm_ingest_invalid' USING ERRCODE = 'check_violation';
  ELSE
    IF jsonb_array_length(p -> 'messages') > 500 THEN
      RAISE EXCEPTION 'crm_ingest_invalid' USING ERRCODE = 'check_violation';
    END IF;
  END IF;

  -- Two batches for the same contact must not both create a prospect.
  PERFORM pg_advisory_xact_lock(hashtext('chatbotx:' || v_contact_id));

  SELECT l.id, l.prospect_id
    INTO v_link_id, v_prospect_id
    FROM public.crm_channel_links l
   WHERE l.provider = 'chatbotx' AND l.external_id = v_contact_id;

  -- Nothing to store and no link yet: do not create a prospect for an empty batch.
  IF v_link_id IS NULL AND jsonb_array_length(p -> 'messages') = 0 THEN
    RETURN jsonb_build_object('prospect_id', NULL, 'created_prospect', false, 'inserted', 0);
  END IF;

  IF v_link_id IS NULL THEN
    -- Same person already typed in by hand? Phone first (9+ digits), then email. Never a lost prospect.
    v_digits := regexp_replace(COALESCE(v_phone, ''), '\D', '', 'g');
    -- Compare the last 9 digits on both sides: the same number shows up as +84 912... / 0912...
    -- (VN) or +1 555... / 555... (US), so a full-string match would miss it.
    IF char_length(v_digits) >= 9 THEN
      SELECT pr.id INTO v_prospect_id
        FROM public.crm_prospects pr
       WHERE pr.phone_normalized IS NOT NULL
         AND right(pr.phone_normalized, 9) = right(v_digits, 9)
         AND pr.stage <> 'lost'
       ORDER BY pr.created_at
       LIMIT 1;
    END IF;
    IF v_prospect_id IS NULL AND v_email IS NOT NULL THEN
      SELECT pr.id INTO v_prospect_id
        FROM public.crm_prospects pr
       WHERE lower(btrim(pr.email)) = lower(v_email) AND pr.stage <> 'lost'
       ORDER BY pr.created_at
       LIMIT 1;
    END IF;

    IF v_prospect_id IS NULL THEN
      INSERT INTO public.crm_prospects (full_name, phone, email, source, source_detail, stage)
      VALUES (
        COALESCE(NULLIF(btrim(left(v_name, 200)), ''), 'Khách ChatbotX'),
        left(v_phone, 40),
        left(v_email, 200),
        'chatbotx',
        left(v_page, 200),
        'new'
      )
      RETURNING id INTO v_prospect_id;
      v_created := true;
    END IF;

    INSERT INTO public.crm_channel_links (prospect_id, provider, external_id, display_name)
    VALUES (v_prospect_id, 'chatbotx', v_contact_id, left(v_name, 200))
    RETURNING id INTO v_link_id;
  END IF;

  INSERT INTO public.crm_messages (
    channel_link_id, provider, external_message_id, external_conversation_id, channel,
    direction, sender_type, sender_external_id, body, attachments, sent_at
  )
  SELECT v_link_id, 'chatbotx', m.external_id, v_conv_id, v_channel,
         m.direction, m.sender_type, m.sender_external_id,
         left(COALESCE(m.body, ''), 5000), COALESCE(m.attachments, '[]'::jsonb), m.sent_at
    FROM jsonb_to_recordset(p -> 'messages') AS m(
           external_id        text,
           direction          text,
           sender_type        text,
           sender_external_id text,
           body               text,
           attachments        jsonb,
           sent_at            timestamptz
         )
  ON CONFLICT (provider, external_message_id) DO NOTHING;
  GET DIAGNOSTICS v_inserted = ROW_COUNT;

  -- Stamps come from the whole batch (not only new rows) and only ever move forward.
  -- LEAST(sent_at, now()): a future-dated message must not pin a stamp ahead of real time.
  SELECT max(LEAST(m.sent_at, now())) FILTER (WHERE m.direction = 'in'),
         max(LEAST(m.sent_at, now())) FILTER (WHERE m.direction = 'out'),
         max(LEAST(m.sent_at, now())) FILTER (WHERE m.direction = 'out' AND m.sender_type = 'user')
    INTO v_in, v_out, v_human
    FROM jsonb_to_recordset(p -> 'messages') AS m(
           direction   text,
           sender_type text,
           sent_at     timestamptz
         );

  UPDATE public.crm_prospects pr
     SET last_inbound_at     = GREATEST(pr.last_inbound_at, v_in),
         last_outbound_at    = GREATEST(pr.last_outbound_at, v_out),
         last_human_reply_at = GREATEST(pr.last_human_reply_at, v_human)
   WHERE pr.id = v_prospect_id
     AND ((v_in    IS NOT NULL AND (pr.last_inbound_at     IS NULL OR v_in    > pr.last_inbound_at))
       OR (v_out   IS NOT NULL AND (pr.last_outbound_at    IS NULL OR v_out   > pr.last_outbound_at))
       OR (v_human IS NOT NULL AND (pr.last_human_reply_at IS NULL OR v_human > pr.last_human_reply_at)));

  RETURN jsonb_build_object(
    'prospect_id', v_prospect_id,
    'created_prospect', v_created,
    'inserted', v_inserted
  );
END;
$$;
REVOKE EXECUTE ON FUNCTION public.crm_ingest_chat(jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.crm_ingest_chat(jsonb) TO service_role;

-- ── move a link (admin) ──────────────────────────────────────────────────
-- Messages hang off the link, so re-pointing the link moves the history. The stamps are
-- rebuilt for both prospects from all of their links (NULL when none are left).
CREATE FUNCTION public.crm_move_channel_link(p_link_id uuid, p_prospect_id uuid)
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
         last_human_reply_at = s.human_at
    FROM (
      SELECT t.id,
             (SELECT max(LEAST(m.sent_at, now()))
                FROM public.crm_messages m
                JOIN public.crm_channel_links l ON l.id = m.channel_link_id
               WHERE l.prospect_id = t.id AND m.direction = 'in') AS in_at,
             (SELECT max(LEAST(m.sent_at, now()))
                FROM public.crm_messages m
                JOIN public.crm_channel_links l ON l.id = m.channel_link_id
               WHERE l.prospect_id = t.id AND m.direction = 'out') AS out_at,
             (SELECT max(LEAST(m.sent_at, now()))
                FROM public.crm_messages m
                JOIN public.crm_channel_links l ON l.id = m.channel_link_id
               WHERE l.prospect_id = t.id AND m.direction = 'out' AND m.sender_type = 'user') AS human_at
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
