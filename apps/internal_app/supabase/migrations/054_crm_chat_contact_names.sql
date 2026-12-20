-- 054_crm_chat_contact_names.sql
--
-- Manna CRM x ChatbotX: keep the customer's name in step with ChatbotX.
-- Builds on 049. Owner runs this in the SQL editor. Next migration is 055.
--
-- Why: a prospect created while ChatbotX had no name stayed "Khách ChatbotX" for good. 049 never
-- touched full_name, and renaming a contact in ChatbotX adds no message, so the sync never looked
-- at that contact again.
--
-- Changes:
--   1. crm_channel_links.name_checked_at: when the sync last read this contact from ChatbotX.
--   2. crm_apply_chat_contact(link, name, phone, email, is_fb), helper, no grants (called only by
--      the two definer functions below). With a non-empty ChatbotX name:
--        - full_name takes it when full_name is blank, the placeholder 'Khách ChatbotX', or still
--          equal to the last name that came from ChatbotX (crm_channel_links.display_name).
--          A name sales typed (anything else) is never overwritten.
--        - facebook_name (messenger/facebook only) takes it when blank or still equal to that
--          last ChatbotX name.
--        - display_name takes it.
--      phone / email are filled only when the prospect has none. Nothing is written when nothing
--      changes, so the 045 edit log gets one row per real change (no author = sync).
--   3. crm_ingest_chat: the 049 facebook_name fill is replaced by a call to the helper.
--      Everything else is exactly as in 049.
--   4. crm_refresh_chat_contact(p jsonb), service_role only: the sync calls it for contacts whose
--      conversation had no new message, so a rename in ChatbotX still reaches the CRM. Stamps
--      name_checked_at even when the contact has no name (or no longer exists), so the queue moves.
--
-- Grants: crm_ingest_chat unchanged (service_role only); crm_refresh_chat_contact service_role only;
-- the helper is revoked from everyone.

BEGIN;

ALTER TABLE public.crm_channel_links ADD COLUMN IF NOT EXISTS name_checked_at timestamptz;
CREATE INDEX IF NOT EXISTS crm_channel_links_name_checked_idx
  ON public.crm_channel_links (provider, name_checked_at NULLS FIRST);

CREATE OR REPLACE FUNCTION public.crm_apply_chat_contact(
  p_link_id uuid, p_name text, p_phone text, p_email text, p_is_fb boolean
)
RETURNS boolean
LANGUAGE plpgsql VOLATILE SET search_path = public AS $$
DECLARE
  v_name     text := NULLIF(btrim(left(p_name, 200)), '');
  v_phone    text := NULLIF(btrim(left(p_phone, 40)), '');
  v_email    text := NULLIF(btrim(left(p_email, 200)), '');
  v_prospect uuid;
  v_old      text;
  pr         public.crm_prospects%ROWTYPE;
  n_full     text;
  n_fb       text;
  n_phone    text;
  n_email    text;
  v_changed  boolean := false;
BEGIN
  SELECT l.prospect_id, NULLIF(btrim(l.display_name), '')
    INTO v_prospect, v_old
    FROM public.crm_channel_links l
   WHERE l.id = p_link_id
     FOR UPDATE;
  IF v_prospect IS NULL THEN
    RETURN false;
  END IF;

  SELECT * INTO pr FROM public.crm_prospects WHERE id = v_prospect FOR UPDATE;
  IF NOT FOUND THEN
    RETURN false;
  END IF;

  n_full  := pr.full_name;
  n_fb    := pr.facebook_name;
  n_phone := pr.phone;
  n_email := pr.email;

  IF v_name IS NOT NULL THEN
    IF btrim(COALESCE(pr.full_name, '')) = ''
       OR pr.full_name = 'Khách ChatbotX'
       OR (v_old IS NOT NULL AND pr.full_name = v_old) THEN
      n_full := v_name;
    END IF;
    IF p_is_fb AND (btrim(COALESCE(pr.facebook_name, '')) = ''
                    OR (v_old IS NOT NULL AND pr.facebook_name = v_old)) THEN
      n_fb := v_name;
    END IF;
  END IF;
  IF v_phone IS NOT NULL AND btrim(COALESCE(pr.phone, '')) = '' THEN
    n_phone := v_phone;
  END IF;
  IF v_email IS NOT NULL AND btrim(COALESCE(pr.email, '')) = '' THEN
    n_email := v_email;
  END IF;

  IF n_full IS DISTINCT FROM pr.full_name OR n_fb IS DISTINCT FROM pr.facebook_name
     OR n_phone IS DISTINCT FROM pr.phone OR n_email IS DISTINCT FROM pr.email THEN
    UPDATE public.crm_prospects
       SET full_name = n_full, facebook_name = n_fb, phone = n_phone, email = n_email
     WHERE id = v_prospect;
    v_changed := true;
  END IF;

  IF v_name IS NOT NULL THEN
    UPDATE public.crm_channel_links
       SET display_name = v_name
     WHERE id = p_link_id AND display_name IS DISTINCT FROM v_name;
  END IF;

  RETURN v_changed;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.crm_apply_chat_contact(uuid, text, text, text, boolean) FROM PUBLIC, anon, authenticated, service_role;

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

  -- Name, Facebook name, phone, email from the ChatbotX contact (rules in crm_apply_chat_contact).
  -- Covers a prospect that was just created, one matched by phone/email, and one already linked.
  PERFORM public.crm_apply_chat_contact(v_link_id, v_name, v_phone, v_email, v_is_fb);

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

CREATE OR REPLACE FUNCTION public.crm_refresh_chat_contact(p jsonb)
RETURNS jsonb
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_contact_id text := NULLIF(btrim(p ->> 'external_id'), '');
  v_link_id    uuid;
  v_is_fb      boolean;
  v_changed    boolean := false;
BEGIN
  IF v_contact_id IS NULL THEN
    RAISE EXCEPTION 'crm_ingest_invalid' USING ERRCODE = 'check_violation';
  END IF;

  -- Same lock as crm_ingest_chat, so a refresh and an ingest for one contact never interleave.
  PERFORM pg_advisory_xact_lock(hashtext('chatbotx:' || v_contact_id));

  SELECT l.id INTO v_link_id
    FROM public.crm_channel_links l
   WHERE l.provider = 'chatbotx' AND l.external_id = v_contact_id;
  IF v_link_id IS NULL THEN
    RETURN jsonb_build_object('found', false, 'changed', false);
  END IF;

  -- Facebook name only when this contact talks to us on Messenger/Facebook.
  SELECT EXISTS (
    SELECT 1 FROM public.crm_messages m
     WHERE m.channel_link_id = v_link_id AND m.channel IN ('messenger', 'facebook')
  ) INTO v_is_fb;

  v_changed := public.crm_apply_chat_contact(
    v_link_id, p ->> 'name', p ->> 'phone', p ->> 'email', v_is_fb
  );

  UPDATE public.crm_channel_links SET name_checked_at = now() WHERE id = v_link_id;

  RETURN jsonb_build_object('found', true, 'changed', v_changed);
END;
$$;
REVOKE EXECUTE ON FUNCTION public.crm_refresh_chat_contact(jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.crm_refresh_chat_contact(jsonb) TO service_role;

COMMIT;
