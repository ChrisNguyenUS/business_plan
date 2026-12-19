-- 049_crm_chat_facebook_name.sql
--
-- Manna CRM x ChatbotX: fill crm_prospects.facebook_name from the ChatbotX contact name.
-- Builds on 047. Owner runs this in the SQL editor. Next migration is 050.
--
-- Changes (crm_ingest_chat(jsonb) only, CREATE OR REPLACE, same signature and grants):
--   When the conversation channel is 'messenger' (or 'facebook') and the ChatbotX contact
--   name is not empty, that name is the customer's Facebook name:
--     - a prospect created from chat gets facebook_name = left(name, 200)
--     - an existing prospect (already linked, or matched by phone/email) gets it only when
--       facebook_name is NULL or blank; a value sales typed is never overwritten
--   full_name of an existing prospect is never touched. Other channels (zalo, ...) leave
--   facebook_name alone. Everything else is exactly as in 047.
--   Note: filling an existing prospect fires the 045 edit-log trigger (one history row, no author).
--
-- Grants are unchanged: service_role only.

BEGIN;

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
  v_is_fb       boolean;
  v_link_id     uuid;
  v_prospect_id uuid;
  v_created     boolean := false;
  v_inserted    integer := 0;
  v_in          timestamptz;
  v_out         timestamptz;
  v_human       timestamptz;
BEGIN
  -- On Messenger/Facebook the ChatbotX contact name is the customer's Facebook name.
  v_is_fb := v_channel IN ('messenger', 'facebook') AND v_name IS NOT NULL;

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
      INSERT INTO public.crm_prospects (full_name, phone, email, facebook_name, source, source_detail, stage)
      VALUES (
        COALESCE(NULLIF(btrim(left(v_name, 200)), ''), 'Khách ChatbotX'),
        left(v_phone, 40),
        left(v_email, 200),
        CASE WHEN v_is_fb THEN left(v_name, 200) END,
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

  -- Facebook name: fill only when empty, so what sales typed is never overwritten.
  -- Covers a prospect that was just created, one matched by phone/email, and one already linked.
  IF v_is_fb THEN
    UPDATE public.crm_prospects pr
       SET facebook_name = left(v_name, 200)
     WHERE pr.id = v_prospect_id
       AND (pr.facebook_name IS NULL OR btrim(pr.facebook_name) = '');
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

COMMIT;
