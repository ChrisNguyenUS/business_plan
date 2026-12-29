-- 058_crm_push_notifications.sql
--
-- Manna CRM: push notifications to a salesperson's phone (customer wrote, follow-up due,
-- appointment in 30 minutes). Spec: docs/superpowers/specs/2026-12-29-crm-push-notifications-design.md
-- Builds on 041 (follow-ups, time zones), 046 (chat stamps), 048 (vault secret pattern).
--
--   crm_push_subscriptions   one row per device; written only through crm_push_save / _remove
--   crm_push_queue           what to send and what was sent; UNIQUE (user_id, dedupe_key)
--   crm_push_collect()       finds due events by STATE and queues them (no trigger on messages)
--   crm_push_tick()          collect, then call the Edge Function crm-push-send if anything is ready
--   crm_push_claim / _finish / _forget / _authorized   service_role only (the Edge Function)
--
-- A customer nobody owns goes to admins only (owner 2026-12-29).
-- A device counts only while the sign-in that saved it lives (crm_push_devices): signing out on
-- any device, or a new password from an admin, ends every sign-in, and a lost phone goes quiet.
-- Both tables: no grant and no policy for authenticated, so no app user can read an endpoint.
-- The owner runs this in the SQL editor. No schedule here: 059 adds it once a test push works.

BEGIN;

-- ── tables ───────────────────────────────────────────────────────────────
-- The endpoint is a URL the server will call, so only known push services are accepted.
-- Mirrored by isPushEndpoint() in functions/crm-push-send/webpush.ts.
CREATE TABLE public.crm_push_subscriptions (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id       uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  endpoint      text NOT NULL UNIQUE CHECK (
                  char_length(endpoint) <= 1000
                  AND endpoint ~ '^https://(fcm\.googleapis\.com|([a-z0-9-]+\.)*push\.apple\.com|updates\.push\.services\.mozilla\.com|([a-z0-9-]+\.)+notify\.windows\.com)/[^[:space:]]+$'),
  p256dh        text NOT NULL CHECK (p256dh ~ '^[A-Za-z0-9_-]{80,200}=*$'),
  auth          text NOT NULL CHECK (auth ~ '^[A-Za-z0-9_-]{16,100}=*$'),
  session_id    uuid NOT NULL, -- auth.sessions id of the sign-in that saved it
  created_at    timestamptz NOT NULL DEFAULT now(),
  last_seen_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX crm_push_subscriptions_user_idx ON public.crm_push_subscriptions (user_id);

CREATE TABLE public.crm_push_queue (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id      uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  prospect_id  uuid REFERENCES public.crm_prospects(id) ON DELETE CASCADE,
  kind         text NOT NULL CHECK (kind IN ('chat', 'follow_up', 'appointment', 'test')),
  dedupe_key   text NOT NULL CHECK (char_length(dedupe_key) <= 200),
  event_at     timestamptz NOT NULL,
  send_after   timestamptz NOT NULL DEFAULT now(),
  status       text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'sending', 'sent', 'skipped', 'failed')),
  attempts     smallint NOT NULL DEFAULT 0,
  claimed_at   timestamptz,
  sent_at      timestamptz,
  last_error   text CHECK (last_error IS NULL OR char_length(last_error) <= 200),
  created_at   timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT crm_push_queue_dedupe UNIQUE (user_id, dedupe_key),
  CONSTRAINT crm_push_queue_has_prospect CHECK (kind = 'test' OR prospect_id IS NOT NULL)
);
CREATE INDEX crm_push_queue_ready_idx    ON public.crm_push_queue (send_after) WHERE status IN ('pending', 'sending');
CREATE INDEX crm_push_queue_prospect_idx ON public.crm_push_queue (prospect_id);
CREATE INDEX crm_push_queue_created_idx  ON public.crm_push_queue (created_at);

ALTER TABLE public.crm_push_subscriptions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.crm_push_queue         ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.crm_push_subscriptions, public.crm_push_queue FROM PUBLIC, anon, authenticated;
GRANT ALL ON TABLE public.crm_push_subscriptions, public.crm_push_queue TO service_role;

-- ── shared secret between the cron job and the Edge Function (same as 048) ─
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM vault.secrets WHERE name = 'crm_push_secret') THEN
    PERFORM vault.create_secret(
      encode(extensions.gen_random_bytes(32), 'hex'),
      'crm_push_secret',
      'Shared secret between pg_cron and the crm-push-send Edge Function'
    );
  END IF;
END
$$;

CREATE FUNCTION public.crm_push_authorized(p_secret text)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT coalesce(p_secret, '') <> ''
     AND EXISTS (SELECT 1 FROM vault.decrypted_secrets
                  WHERE name = 'crm_push_secret' AND decrypted_secret = p_secret);
$$;

-- ── rules ────────────────────────────────────────────────────────────────
-- Same rule as awaitingReply / isLostReturned in apps/crm/src/lib/crm/chat.ts.
CREATE FUNCTION public.crm_push_chat_waiting(p_stage text, p_inbound timestamptz, p_human timestamptz, p_stage_changed timestamptz)
RETURNS boolean
LANGUAGE sql IMMUTABLE SET search_path = public AS $$
  SELECT p_inbound IS NOT NULL
     AND p_inbound > COALESCE(p_human, '-infinity'::timestamptz)
     AND (p_stage NOT IN ('signed', 'lost') OR (p_stage = 'lost' AND p_inbound > p_stage_changed));
$$;

-- Quiet hours 21:00-08:00 in the person's own zone: the next 08:00 there, else p_at itself.
CREATE FUNCTION public.crm_push_after_quiet(p_at timestamptz, p_tz text)
RETURNS timestamptz
LANGUAGE sql STABLE SET search_path = public AS $$
  SELECT CASE
    WHEN (p_at AT TIME ZONE p_tz)::time >= time '21:00' THEN ((p_at AT TIME ZONE p_tz)::date + 1 + time '08:00') AT TIME ZONE p_tz
    WHEN (p_at AT TIME ZONE p_tz)::time <  time '08:00' THEN ((p_at AT TIME ZONE p_tz)::date + time '08:00') AT TIME ZONE p_tz
    ELSE p_at
  END;
$$;

-- A person's devices that may be sent to: the saving sign-in still exists and is theirs.
-- Rows of ended sign-ins stay; the next save from that phone takes the row over.
CREATE FUNCTION public.crm_push_devices(p_user uuid)
RETURNS SETOF public.crm_push_subscriptions
LANGUAGE sql STABLE SET search_path = public AS $$
  SELECT s.* FROM public.crm_push_subscriptions s
    JOIN auth.sessions a ON a.id = s.session_id AND a.user_id = s.user_id
   WHERE s.user_id = p_user AND (a.not_after IS NULL OR a.not_after > now());
$$;

-- ── collect ──────────────────────────────────────────────────────────────
-- Reads the current state, so a missed minute is caught by the next one. The 60-minute
-- limits keep a history import, a long outage or the first run from sending old news.
CREATE FUNCTION public.crm_push_collect()
RETURNS integer
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_added integer;
BEGIN
  DELETE FROM public.crm_push_queue WHERE created_at < now() - interval '30 days';

  WITH due AS (
    SELECT 'chat'::text AS kind, pr.id AS prospect_id, pr.owner_id AS who, pr.last_inbound_at AS event_at,
           'chat:' || pr.id || ':' || extract(epoch FROM pr.last_inbound_at) AS dedupe_key
      FROM public.crm_prospects pr
     WHERE pr.last_inbound_at > now() - interval '60 minutes'
       AND public.crm_push_chat_waiting(pr.stage, pr.last_inbound_at, pr.last_human_reply_at, pr.stage_changed_at)
    UNION ALL
    SELECT 'follow_up', f.prospect_id, COALESCE(f.assigned_to, pr.owner_id), f.due_at, 'fu:' || f.id
      FROM public.crm_follow_ups f
      JOIN public.crm_prospects pr ON pr.id = f.prospect_id
     WHERE f.status = 'open' AND f.due_at <= now() AND f.due_at > now() - interval '60 minutes'
       AND pr.stage NOT IN ('signed', 'lost')
    UNION ALL
    SELECT 'appointment', pr.id, pr.owner_id, pr.appointment_at,
           'appt:' || pr.id || ':' || extract(epoch FROM pr.appointment_at)
      FROM public.crm_prospects pr
     WHERE pr.stage = 'appointment' AND pr.appointment_at > now() AND pr.appointment_at <= now() + interval '30 minutes'
  ), people AS (
    SELECT p.id, p.role, p.timezone
      FROM public.profiles p
     WHERE p.role IN ('admin', 'sales')
       AND EXISTS (SELECT 1 FROM public.crm_push_devices(p.id))
  )
  INSERT INTO public.crm_push_queue (user_id, prospect_id, kind, dedupe_key, event_at, send_after)
  SELECT u.id, d.prospect_id, d.kind, d.dedupe_key, d.event_at,
         CASE WHEN d.kind = 'chat' THEN public.crm_push_after_quiet(now(), u.timezone) ELSE now() END
    FROM due d
    JOIN people u ON (d.who = u.id OR (d.who IS NULL AND u.role = 'admin'))
   -- A sent chat notification whose event_at reaches this message already covered it (claim
   -- sets event_at to the newest one). Not sent_at: the sync is up to 5 minutes behind.
   WHERE d.kind <> 'chat'
      OR NOT EXISTS (
           SELECT 1 FROM public.crm_push_queue q
            WHERE q.user_id = u.id AND q.prospect_id = d.prospect_id AND q.kind = 'chat'
              AND (q.status IN ('pending', 'sending')
                   OR (q.status = 'sent' AND (q.sent_at > now() - interval '15 minutes' OR q.event_at >= d.event_at))))
  ON CONFLICT (user_id, dedupe_key) DO NOTHING;
  GET DIAGNOSTICS v_added = ROW_COUNT;
  RETURN v_added;
END;
$$;

-- ── claim: take ready rows, re-check each one, hand back what is still true ─
-- A row ready for more than 60 minutes is skipped, so an outage does not send old news.
-- Measured from send_after: quiet hours and retries move it forward.
CREATE FUNCTION public.crm_push_claim(p_limit integer DEFAULT 200)
RETURNS TABLE (id uuid, user_id uuid, kind text, prospect_id uuid, full_name text, event_at timestamptz, timezone text, devices jsonb)
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public AS $$
#variable_conflict use_column
DECLARE
  v_ids uuid[];
BEGIN
  -- A run that died three times on the same row stops here.
  UPDATE public.crm_push_queue q SET status = 'failed', last_error = 'stuck'
   WHERE q.status = 'sending' AND q.claimed_at < now() - interval '5 minutes' AND q.attempts >= 3;

  WITH ready AS (
    SELECT q.id FROM public.crm_push_queue q
     WHERE (q.status = 'pending' AND q.send_after <= now())
        OR (q.status = 'sending' AND q.claimed_at < now() - interval '5 minutes')
     ORDER BY q.send_after
     LIMIT p_limit
     FOR UPDATE SKIP LOCKED
  ), taken AS (
    UPDATE public.crm_push_queue q SET status = 'sending', attempts = q.attempts + 1, claimed_at = now()
      FROM ready WHERE q.id = ready.id
    RETURNING q.id
  )
  SELECT array_agg(taken.id) INTO v_ids FROM taken;
  IF v_ids IS NULL THEN
    RETURN;
  END IF;

  -- One chat notification covers every message up to now: record the newest one it covers.
  UPDATE public.crm_push_queue q SET event_at = pr.last_inbound_at
    FROM public.crm_prospects pr
   WHERE q.id = ANY (v_ids) AND q.kind = 'chat' AND pr.id = q.prospect_id AND pr.last_inbound_at IS NOT NULL;

  UPDATE public.crm_push_queue q SET status = 'skipped'
   WHERE q.id = ANY (v_ids)
     AND NOT (
       q.send_after > now() - interval '60 minutes'
       AND EXISTS (SELECT 1 FROM public.profiles p JOIN auth.users au ON au.id = p.id
                WHERE p.id = q.user_id AND p.role IN ('admin', 'sales')
                  AND (au.banned_until IS NULL OR au.banned_until <= now()))
       AND EXISTS (SELECT 1 FROM public.crm_push_devices(q.user_id))
       AND (q.kind = 'test' OR EXISTS (
         SELECT 1
           FROM public.crm_prospects pr
           JOIN public.profiles me ON me.id = q.user_id
           LEFT JOIN public.crm_follow_ups f
             ON q.kind = 'follow_up' AND f.prospect_id = pr.id AND f.status = 'open' AND f.due_at = q.event_at
          WHERE pr.id = q.prospect_id
            AND CASE q.kind
                  WHEN 'chat' THEN public.crm_push_chat_waiting(pr.stage, pr.last_inbound_at, pr.last_human_reply_at, pr.stage_changed_at)
                  WHEN 'follow_up' THEN f.id IS NOT NULL AND pr.stage NOT IN ('signed', 'lost')
                  WHEN 'appointment' THEN pr.stage = 'appointment' AND pr.appointment_at = q.event_at AND pr.appointment_at > now()
                END
            AND CASE WHEN COALESCE(f.assigned_to, pr.owner_id) IS NULL THEN me.role = 'admin'
                     ELSE COALESCE(f.assigned_to, pr.owner_id) = q.user_id END
       ))
     );

  RETURN QUERY
    SELECT q.id, q.user_id, q.kind, q.prospect_id, pr.full_name, q.event_at, p.timezone,
           (SELECT jsonb_agg(jsonb_build_object('endpoint', s.endpoint, 'p256dh', s.p256dh, 'auth', s.auth))
              FROM public.crm_push_devices(q.user_id) s)
      FROM public.crm_push_queue q
      JOIN public.profiles p ON p.id = q.user_id
      LEFT JOIN public.crm_prospects pr ON pr.id = q.prospect_id
     WHERE q.id = ANY (v_ids) AND q.status = 'sending'
     ORDER BY q.user_id, q.event_at;
END;
$$;

-- p_result: sent | failed | retry (retry becomes failed on the third attempt).
CREATE FUNCTION public.crm_push_finish(p_ids uuid[], p_result text, p_error text DEFAULT NULL)
RETURNS void
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF p_result IS NULL OR p_result NOT IN ('sent', 'failed', 'retry') THEN
    RAISE EXCEPTION 'bad_input' USING ERRCODE = 'check_violation';
  END IF;
  UPDATE public.crm_push_queue q
     SET status     = CASE WHEN p_result <> 'retry' THEN p_result WHEN q.attempts >= 3 THEN 'failed' ELSE 'pending' END,
         sent_at    = CASE WHEN p_result = 'sent' THEN now() END,
         send_after = CASE WHEN p_result = 'retry' THEN now() + interval '1 minute' ELSE q.send_after END,
         last_error = left(p_error, 200)
   WHERE q.id = ANY (p_ids) AND q.status = 'sending';
END;
$$;

CREATE FUNCTION public.crm_push_forget(p_endpoint text)
RETURNS void
LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path = public AS $$
  DELETE FROM public.crm_push_subscriptions WHERE endpoint = p_endpoint;
$$;

-- ── what a signed-in CRM user may call ───────────────────────────────────
-- A device belongs to whoever is signed in on it: saving moves it to the caller.
CREATE FUNCTION public.crm_push_save(p_endpoint text, p_p256dh text, p_auth text)
RETURNS void
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_session uuid := auth.jwt() ->> 'session_id';
BEGIN
  IF NOT public.is_crm_user() OR v_session IS NULL THEN
    RAISE EXCEPTION 'not_allowed' USING ERRCODE = 'insufficient_privilege';
  END IF;
  INSERT INTO public.crm_push_subscriptions AS s (user_id, endpoint, p256dh, auth, session_id)
  VALUES (auth.uid(), p_endpoint, p_p256dh, p_auth, v_session)
  ON CONFLICT (endpoint) DO UPDATE
    SET user_id = EXCLUDED.user_id, p256dh = EXCLUDED.p256dh, auth = EXCLUDED.auth,
        session_id = EXCLUDED.session_id, last_seen_at = clock_timestamp();
  -- At most 10 devices each: the ones not opened for longest go first.
  DELETE FROM public.crm_push_subscriptions
   WHERE id IN (SELECT id FROM public.crm_push_subscriptions
                 WHERE user_id = auth.uid()
                 ORDER BY (endpoint = p_endpoint) DESC, last_seen_at DESC
                OFFSET 10);
END;
$$;

CREATE FUNCTION public.crm_push_remove(p_endpoint text)
RETURNS void
LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path = public AS $$
  DELETE FROM public.crm_push_subscriptions WHERE endpoint = p_endpoint AND user_id = auth.uid();
$$;

CREATE FUNCTION public.crm_push_test()
RETURNS void
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT public.is_crm_user() THEN
    RAISE EXCEPTION 'not_allowed' USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.crm_push_devices(auth.uid())) THEN
    RAISE EXCEPTION 'crm_push_no_device' USING ERRCODE = 'no_data_found';
  END IF;
  -- The key holds the minute, so a double tap cannot queue two.
  INSERT INTO public.crm_push_queue (user_id, kind, dedupe_key, event_at)
  VALUES (auth.uid(), 'test', 'test:' || floor(extract(epoch FROM now()) / 60), now())
  ON CONFLICT (user_id, dedupe_key) DO NOTHING;
END;
$$;

-- ── cron entry point (059 schedules it) ──────────────────────────────────
CREATE FUNCTION public.crm_push_tick()
RETURNS void
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public AS $$
BEGIN
  PERFORM public.crm_push_collect();
  IF EXISTS (SELECT 1 FROM public.crm_push_queue
              WHERE (status = 'pending' AND send_after <= now())
                 OR (status = 'sending' AND claimed_at < now() - interval '5 minutes')) THEN
    PERFORM net.http_post(
      url := 'https://ffsrlmtqzlidnuitkdvw.supabase.co/functions/v1/crm-push-send',
      headers := jsonb_build_object(
        'content-type', 'application/json',
        'x-push-secret', (SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name = 'crm_push_secret')
      ),
      body := '{}'::jsonb,
      timeout_milliseconds := 60000
    );
  END IF;
END;
$$;

-- ── who may call what ────────────────────────────────────────────────────
REVOKE EXECUTE ON FUNCTION public.crm_push_authorized(text)             FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.crm_push_chat_waiting(text, timestamptz, timestamptz, timestamptz) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.crm_push_after_quiet(timestamptz, text) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.crm_push_devices(uuid)                FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.crm_push_collect()                    FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.crm_push_claim(integer)               FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.crm_push_finish(uuid[], text, text)   FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.crm_push_forget(text)                 FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.crm_push_tick()                       FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.crm_push_authorized(text)           TO service_role;
GRANT EXECUTE ON FUNCTION public.crm_push_claim(integer)             TO service_role;
GRANT EXECUTE ON FUNCTION public.crm_push_finish(uuid[], text, text) TO service_role;
GRANT EXECUTE ON FUNCTION public.crm_push_forget(text)               TO service_role;

REVOKE EXECUTE ON FUNCTION public.crm_push_save(text, text, text) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.crm_push_remove(text)           FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.crm_push_test()                 FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.crm_push_save(text, text, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.crm_push_remove(text)           TO authenticated;
GRANT EXECUTE ON FUNCTION public.crm_push_test()                 TO authenticated;

COMMIT;
