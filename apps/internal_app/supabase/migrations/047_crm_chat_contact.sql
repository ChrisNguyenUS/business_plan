-- 047_crm_chat_contact.sql
--
-- Manna CRM x ChatbotX, step A2: sending from the CRM, and human chat replies count as contact.
-- Design: docs/crm/chatbotx-sync-design.md §1, §5, §5b. Builds on 046.
--
-- Rule: crm_prospects.last_contacted_at =
--         GREATEST(newest crm_interactions.occurred_at with outcome reached/refused,
--                  crm_prospects.last_human_reply_at)
-- Customer, bot and 'api' messages never count. last_attempt_at is unchanged (interactions only).
--
-- Changes:
--   crm_messages.sent_by               new column -> profiles (ON DELETE SET NULL) + index; null for
--                                      messages that came in through sync. No new grants.
--   crm_touch_last_contacted()         CREATE OR REPLACE: last_contacted_at uses the rule above
--   crm_ingest_chat(jsonb)             CREATE OR REPLACE: per-message sent_by (must be an admin/sales
--                                      profile on an outbound 'user' message, else crm_ingest_invalid);
--                                      relabels a row sync stored first as 'api'; batch de-duplicated;
--                                      'inserted' counts only new rows; raises last_contacted_at from
--                                      human replies
--   crm_move_channel_link(uuid, uuid)  CREATE OR REPLACE: recompute also sets last_contacted_at
--
-- Grants are unchanged from 046. Next migration is 048.

BEGIN;

ALTER TABLE public.crm_messages
  ADD COLUMN sent_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL;
CREATE INDEX crm_messages_sent_by_idx ON public.crm_messages (sent_by);

-- Bring existing rows to the new rule (no-op on prod today, kept for correctness).
UPDATE public.crm_prospects
   SET last_contacted_at = last_human_reply_at
 WHERE last_human_reply_at IS NOT NULL
   AND (last_contacted_at IS NULL OR last_human_reply_at > last_contacted_at);

-- ── interactions trigger function ────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.crm_touch_last_contacted()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_prospect uuid;
BEGIN
  IF TG_OP = 'DELETE' THEN
    v_prospect := OLD.prospect_id;
  ELSE
    v_prospect := NEW.prospect_id;
  END IF;
  UPDATE public.crm_prospects p
     SET last_contacted_at = GREATEST(s.reached_at, p.last_human_reply_at),
         last_attempt_at   = s.attempt_at
    FROM (SELECT max(occurred_at) FILTER (WHERE outcome IN ('reached', 'refused')) AS reached_at,
                 max(occurred_at) AS attempt_at
            FROM public.crm_interactions
           WHERE prospect_id = v_prospect) s
   WHERE p.id = v_prospect;
  RETURN NULL;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.crm_touch_last_contacted() FROM PUBLIC, anon, authenticated;

-- ── ingest ───────────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.crm_ingest_chat(p jsonb)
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

  -- sent_by marks a message the CRM itself sent. Checked here, before the lock and any cast:
  -- a string in uuid shape (JSON null = absent), on an outbound 'user' message, by an admin/sales profile.
  IF EXISTS (
    SELECT 1
      FROM jsonb_array_elements(p -> 'messages') AS e(j)
     WHERE jsonb_typeof(e.j -> 'sent_by') IS NOT NULL
       AND jsonb_typeof(e.j -> 'sent_by') <> 'null'
       AND (jsonb_typeof(e.j -> 'sent_by') <> 'string'
            OR (e.j ->> 'sent_by') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$')
  ) THEN
    RAISE EXCEPTION 'crm_ingest_invalid' USING ERRCODE = 'check_violation';
  END IF;
  IF EXISTS (
    SELECT 1
      FROM jsonb_to_recordset(p -> 'messages') AS m(direction text, sender_type text, sent_by uuid)
     WHERE m.sent_by IS NOT NULL
       AND (m.direction <> 'out' OR m.sender_type <> 'user')
  ) THEN
    RAISE EXCEPTION 'crm_ingest_invalid' USING ERRCODE = 'check_violation';
  END IF;
  IF EXISTS (
    SELECT 1
      FROM jsonb_to_recordset(p -> 'messages') AS m(sent_by uuid)
     WHERE m.sent_by IS NOT NULL
       AND NOT EXISTS (
             SELECT 1 FROM public.profiles pf
              WHERE pf.id = m.sent_by AND pf.role IN ('admin', 'sales')
           )
  ) THEN
    RAISE EXCEPTION 'crm_ingest_invalid' USING ERRCODE = 'check_violation';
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

  -- DISTINCT ON: one row per external id, or ON CONFLICT DO UPDATE would hit a row twice
  -- (the copy carrying sent_by wins). If sync stored a CRM send first (sender 'api', no
  -- sent_by), the conflict branch relabels it. 'inserted' counts only new rows:
  -- xmax = 0 on a RETURNING row means INSERT, not the DO UPDATE path.
  WITH src AS (
    SELECT DISTINCT ON (m.external_id)
           m.external_id, m.direction, m.sender_type, m.sender_external_id,
           m.body, m.attachments, m.sent_at, m.sent_by
      FROM jsonb_to_recordset(p -> 'messages') AS m(
             external_id        text,
             direction          text,
             sender_type        text,
             sender_external_id text,
             body               text,
             attachments        jsonb,
             sent_at            timestamptz,
             sent_by            uuid
           )
     ORDER BY m.external_id, (m.sent_by IS NOT NULL) DESC, m.sent_by, m.sent_at DESC
  ), up AS (
    INSERT INTO public.crm_messages (
      channel_link_id, provider, external_message_id, external_conversation_id, channel,
      direction, sender_type, sender_external_id, body, attachments, sent_at, sent_by
    )
    SELECT v_link_id, 'chatbotx', s.external_id, v_conv_id, v_channel,
           s.direction, s.sender_type, s.sender_external_id,
           left(COALESCE(s.body, ''), 5000), COALESCE(s.attachments, '[]'::jsonb), s.sent_at, s.sent_by
      FROM src s
    ON CONFLICT (provider, external_message_id) DO UPDATE
      SET sent_by = EXCLUDED.sent_by, sender_type = 'user'
      WHERE crm_messages.sent_by IS NULL AND EXCLUDED.sent_by IS NOT NULL
        AND crm_messages.channel_link_id = EXCLUDED.channel_link_id
        AND crm_messages.direction = 'out'
        AND crm_messages.sender_type IN ('api', 'user')
    -- xmax = 0 is the standard Postgres idiom for "row was inserted, not updated".
    RETURNING (xmax = 0) AS is_new
  )
  SELECT count(*) FILTER (WHERE is_new) INTO v_inserted FROM up;

  -- Stamps come from the whole batch (not only new rows) and only ever move forward.
  -- last_contacted_at follows human replies only (outbound + sender 'user'); bot, api, 'in' never count.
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
         last_human_reply_at = GREATEST(pr.last_human_reply_at, v_human),
         last_contacted_at   = GREATEST(pr.last_contacted_at, v_human)
   WHERE pr.id = v_prospect_id
     AND ((v_in    IS NOT NULL AND (pr.last_inbound_at     IS NULL OR v_in    > pr.last_inbound_at))
       OR (v_out   IS NOT NULL AND (pr.last_outbound_at    IS NULL OR v_out   > pr.last_outbound_at))
       OR (v_human IS NOT NULL AND (pr.last_human_reply_at IS NULL OR v_human > pr.last_human_reply_at))
       OR (v_human IS NOT NULL AND (pr.last_contacted_at   IS NULL OR v_human > pr.last_contacted_at)));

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
               WHERE l.prospect_id = t.id AND m.direction = 'out') AS out_at,
             (SELECT max(LEAST(m.sent_at, now()))
                FROM public.crm_messages m
                JOIN public.crm_channel_links l ON l.id = m.channel_link_id
               WHERE l.prospect_id = t.id AND m.direction = 'out' AND m.sender_type = 'user') AS human_at,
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
