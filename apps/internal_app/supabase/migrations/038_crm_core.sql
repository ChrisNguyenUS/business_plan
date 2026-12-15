-- 038_crm_core.sql
--
-- Manna CRM, phase 1. Spec: docs/superpowers/specs/2026-12-14-eb3-sales-crm-design.md §6
--
--   admin + sales  crm_prospects       SELECT / INSERT / UPDATE (hand-entered columns only)
--                  crm_interactions    SELECT / INSERT; UPDATE own (admin: all)
--                  crm_stage_events    SELECT (rows come from a trigger)
--                  crm_channel_links   SELECT / INSERT / UPDATE display_name
--   admin          DELETE on all four
--   anyone else    nothing (staff, client, N400 end-users are `authenticated` too)
--
-- System columns (converted_*, last_contacted_at, last_inbound_at,
-- stage_changed_at, created_by) are not granted to authenticated: only
-- definer triggers / functions write them, so a sales user cannot attach a
-- random client uuid to get past crm_prospects_signed_has_client.
-- 'signed' is set only by crm_convert_prospect (039), which raises the
-- crm.converting flag for the guard trigger; only admin may leave 'signed'.
-- Key lists mirror apps/crm/src/lib/crm/stages.ts; both sides are tested
-- against this file.

BEGIN;

-- ── tables ───────────────────────────────────────────────────────────────
CREATE TABLE public.crm_prospects (
  id                     uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  full_name              text NOT NULL CHECK (char_length(btrim(full_name)) BETWEEN 1 AND 200),
  phone                  text CHECK (phone IS NULL OR char_length(phone) <= 40),
  phone_normalized       text GENERATED ALWAYS AS (NULLIF(regexp_replace(COALESCE(phone, ''), '\D', '', 'g'), '')) STORED,
  email                  text CHECK (email IS NULL OR char_length(email) <= 200),
  facebook_name          text CHECK (facebook_name IS NULL OR char_length(facebook_name) <= 200),
  facebook_url           text CHECK (facebook_url IS NULL OR char_length(facebook_url) <= 500),
  birth_year             smallint CHECK (birth_year IS NULL OR birth_year BETWEEN 1900 AND 2100),
  city                   text CHECK (city IS NULL OR char_length(city) <= 100),
  state_region           text CHECK (state_region IS NULL OR char_length(state_region) <= 100),
  residence              text CHECK (residence IS NULL OR residence IN ('vn', 'us')),
  has_spouse             boolean NOT NULL DEFAULT false,
  children_ages          smallint[] NOT NULL DEFAULT '{}' CHECK (
                           cardinality(children_ages) <= 15
                           AND array_position(children_ages, NULL) IS NULL
                           AND 0 <= ALL (children_ages) AND 60 >= ALL (children_ages)),
  source                 text CHECK (source IS NULL OR source IN ('fb_ads', 'tiktok', 'referral', 'chatbotx', 'website', 'other')),
  source_detail          text CHECK (source_detail IS NULL OR char_length(source_detail) <= 200),
  stage                  text NOT NULL DEFAULT 'new',
  appointment_at         timestamptz,
  lost_reason            text CHECK (lost_reason IS NULL OR lost_reason IN ('not_eligible', 'declined', 'no_response', 'price', 'other')),
  lost_note              text CHECK (lost_note IS NULL OR char_length(lost_note) <= 1000),
  owner_id               uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  notes                  text CHECK (notes IS NULL OR char_length(notes) <= 10000),
  last_contacted_at      timestamptz,
  last_inbound_at        timestamptz,
  stage_changed_at       timestamptz NOT NULL DEFAULT now(),
  converted_client_id    uuid UNIQUE REFERENCES public.clients(id) ON DELETE RESTRICT,
  converted_eb3_case_id  uuid REFERENCES public.eb3_cases(id) ON DELETE SET NULL,
  created_by             uuid DEFAULT auth.uid() REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at             timestamptz NOT NULL DEFAULT now(),
  updated_at             timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT crm_prospects_stage_known CHECK (stage IN ('new', 'consulting', 'hot', 'appointment', 'deciding', 'signed', 'lost')),
  CONSTRAINT crm_prospects_lost_has_reason CHECK (stage <> 'lost' OR lost_reason IS NOT NULL),
  CONSTRAINT crm_prospects_signed_has_client CHECK (stage <> 'signed' OR converted_client_id IS NOT NULL)
);

CREATE INDEX crm_prospects_stage_owner_idx    ON public.crm_prospects (stage, owner_id);
CREATE INDEX crm_prospects_owner_id_idx       ON public.crm_prospects (owner_id);
CREATE INDEX crm_prospects_created_by_idx     ON public.crm_prospects (created_by);
CREATE INDEX crm_prospects_phone_norm_idx     ON public.crm_prospects (phone_normalized);
CREATE INDEX crm_prospects_facebook_url_idx   ON public.crm_prospects (facebook_url);
CREATE INDEX crm_prospects_eb3_case_idx       ON public.crm_prospects (converted_eb3_case_id);
CREATE INDEX crm_prospects_last_contacted_idx ON public.crm_prospects (last_contacted_at);

CREATE TABLE public.crm_interactions (
  id                  uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  prospect_id         uuid NOT NULL REFERENCES public.crm_prospects(id) ON DELETE CASCADE,
  occurred_at         timestamptz NOT NULL DEFAULT now() CHECK (occurred_at <= now() + interval '5 minutes'),
  duration_minutes    smallint CHECK (duration_minutes IS NULL OR duration_minutes BETWEEN 0 AND 600),
  channel             text NOT NULL CHECK (channel IN ('call', 'messenger', 'zalo', 'in_person')),
  topics              text[] NOT NULL DEFAULT '{}' CHECK (topics <@ ARRAY['cost', 'wait_time', 'documents', 'employer', 'location', 'dependents', 'visa_bulletin', 'other']::text[]),
  customer_questions  text CHECK (customer_questions IS NULL OR char_length(customer_questions) <= 5000),
  notes_to_remember   text CHECK (notes_to_remember IS NULL OR char_length(notes_to_remember) <= 5000),
  author_id           uuid DEFAULT auth.uid() REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at          timestamptz NOT NULL DEFAULT now(),
  updated_at          timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX crm_interactions_prospect_occurred_idx ON public.crm_interactions (prospect_id, occurred_at DESC);
CREATE INDEX crm_interactions_author_id_idx         ON public.crm_interactions (author_id);

CREATE TABLE public.crm_stage_events (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  prospect_id  uuid NOT NULL REFERENCES public.crm_prospects(id) ON DELETE CASCADE,
  from_stage   text,
  to_stage     text NOT NULL,
  author_id    uuid DEFAULT auth.uid() REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at   timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX crm_stage_events_prospect_idx  ON public.crm_stage_events (prospect_id, created_at DESC);
CREATE INDEX crm_stage_events_author_id_idx ON public.crm_stage_events (author_id);

CREATE TABLE public.crm_channel_links (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  prospect_id   uuid NOT NULL REFERENCES public.crm_prospects(id) ON DELETE CASCADE,
  provider      text NOT NULL CHECK (provider IN ('facebook', 'zalo', 'chatbotx', 'other')),
  external_id   text NOT NULL CHECK (char_length(btrim(external_id)) BETWEEN 1 AND 200),
  display_name  text CHECK (display_name IS NULL OR char_length(display_name) <= 200),
  created_at    timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT crm_channel_links_provider_external_key UNIQUE (provider, external_id)
);

CREATE INDEX crm_channel_links_prospect_idx ON public.crm_channel_links (prospect_id);

-- A label, not an access grant (same idea as clients.source_lead_id, 015).
ALTER TABLE public.clients
  ADD COLUMN source_prospect_id uuid REFERENCES public.crm_prospects(id) ON DELETE SET NULL;
CREATE UNIQUE INDEX clients_source_prospect_id_key
  ON public.clients (source_prospect_id) WHERE source_prospect_id IS NOT NULL;

-- ── triggers ─────────────────────────────────────────────────────────────
CREATE FUNCTION public.crm_touch_updated_at()
RETURNS trigger
LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  NEW.updated_at := now();
  RETURN NEW;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.crm_touch_updated_at() FROM PUBLIC, anon, authenticated;

CREATE TRIGGER crm_prospects_touch
  BEFORE UPDATE ON public.crm_prospects
  FOR EACH ROW EXECUTE FUNCTION public.crm_touch_updated_at();
CREATE TRIGGER crm_interactions_touch
  BEFORE UPDATE ON public.crm_interactions
  FOR EACH ROW EXECUTE FUNCTION public.crm_touch_updated_at();

-- Runs as the caller (no definer): is_admin() must see the real auth.uid().
CREATE FUNCTION public.crm_guard_stage()
RETURNS trigger
LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF NEW.stage IS DISTINCT FROM OLD.stage THEN
    IF NEW.stage = 'signed' AND COALESCE(current_setting('crm.converting', true), '') <> 'on' THEN
      RAISE EXCEPTION 'crm_signed_only_by_convert' USING ERRCODE = 'check_violation';
    END IF;
    IF OLD.stage = 'signed' AND NOT public.is_admin() THEN
      RAISE EXCEPTION 'crm_unsign_admin_only' USING ERRCODE = 'check_violation';
    END IF;
    IF OLD.stage = 'signed' THEN
      -- Admin unsign: drop the link so the client can be deleted (RESTRICT) and re-converted later.
      NEW.converted_client_id := NULL;
      NEW.converted_eb3_case_id := NULL;
    END IF;
    NEW.stage_changed_at := now();
  END IF;
  RETURN NEW;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.crm_guard_stage() FROM PUBLIC, anon, authenticated;

CREATE TRIGGER crm_prospects_guard_stage
  BEFORE UPDATE OF stage ON public.crm_prospects
  FOR EACH ROW EXECUTE FUNCTION public.crm_guard_stage();

-- Definer: crm_stage_events has no INSERT grant for anyone.
CREATE FUNCTION public.crm_log_stage_change()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF TG_OP = 'INSERT' OR NEW.stage IS DISTINCT FROM OLD.stage THEN
    INSERT INTO public.crm_stage_events (prospect_id, from_stage, to_stage)
    VALUES (NEW.id, CASE WHEN TG_OP = 'UPDATE' THEN OLD.stage END, NEW.stage);
  END IF;
  RETURN NULL;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.crm_log_stage_change() FROM PUBLIC, anon, authenticated;

CREATE TRIGGER crm_prospects_log_stage
  AFTER INSERT OR UPDATE OF stage ON public.crm_prospects
  FOR EACH ROW EXECUTE FUNCTION public.crm_log_stage_change();

-- Definer: last_contacted_at is not granted to authenticated. Recomputed as
-- max(occurred_at), so editing or deleting an interaction stays correct.
-- prospect_id of an interaction cannot change (no UPDATE grant on it).
CREATE FUNCTION public.crm_touch_last_contacted()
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
  UPDATE public.crm_prospects
     SET last_contacted_at = (SELECT max(occurred_at) FROM public.crm_interactions WHERE prospect_id = v_prospect)
   WHERE id = v_prospect;
  RETURN NULL;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.crm_touch_last_contacted() FROM PUBLIC, anon, authenticated;

CREATE TRIGGER crm_interactions_touch_prospect
  AFTER INSERT OR UPDATE OF occurred_at OR DELETE ON public.crm_interactions
  FOR EACH ROW EXECUTE FUNCTION public.crm_touch_last_contacted();

-- ── access ───────────────────────────────────────────────────────────────
ALTER TABLE public.crm_prospects     ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.crm_interactions  ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.crm_stage_events  ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.crm_channel_links ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.crm_prospects, public.crm_interactions, public.crm_stage_events, public.crm_channel_links FROM PUBLIC, anon, authenticated;
GRANT ALL ON TABLE public.crm_prospects, public.crm_interactions, public.crm_stage_events, public.crm_channel_links TO service_role;

GRANT SELECT, DELETE ON TABLE public.crm_prospects TO authenticated;
GRANT INSERT (full_name, phone, email, facebook_name, facebook_url, birth_year, city, state_region, residence, has_spouse, children_ages, source, source_detail, stage, appointment_at, lost_reason, lost_note, owner_id, notes) ON TABLE public.crm_prospects TO authenticated;
GRANT UPDATE (full_name, phone, email, facebook_name, facebook_url, birth_year, city, state_region, residence, has_spouse, children_ages, source, source_detail, stage, appointment_at, lost_reason, lost_note, owner_id, notes) ON TABLE public.crm_prospects TO authenticated;

GRANT SELECT, DELETE ON TABLE public.crm_interactions TO authenticated;
GRANT INSERT (prospect_id, occurred_at, duration_minutes, channel, topics, customer_questions, notes_to_remember) ON TABLE public.crm_interactions TO authenticated;
GRANT UPDATE (occurred_at, duration_minutes, channel, topics, customer_questions, notes_to_remember) ON TABLE public.crm_interactions TO authenticated;

GRANT SELECT, DELETE ON TABLE public.crm_stage_events TO authenticated;

GRANT SELECT, DELETE ON TABLE public.crm_channel_links TO authenticated;
GRANT INSERT (prospect_id, provider, external_id, display_name) ON TABLE public.crm_channel_links TO authenticated;
GRANT UPDATE (display_name) ON TABLE public.crm_channel_links TO authenticated;

CREATE POLICY "crm_prospects crm read" ON public.crm_prospects
  FOR SELECT TO authenticated USING ((SELECT public.is_crm_user()));
CREATE POLICY "crm_prospects crm insert" ON public.crm_prospects
  FOR INSERT TO authenticated WITH CHECK ((SELECT public.is_crm_user()));
CREATE POLICY "crm_prospects crm update" ON public.crm_prospects
  FOR UPDATE TO authenticated USING ((SELECT public.is_crm_user())) WITH CHECK ((SELECT public.is_crm_user()));
CREATE POLICY "crm_prospects admin delete" ON public.crm_prospects
  FOR DELETE TO authenticated USING ((SELECT public.is_admin()));

CREATE POLICY "crm_interactions crm read" ON public.crm_interactions
  FOR SELECT TO authenticated USING ((SELECT public.is_crm_user()));
CREATE POLICY "crm_interactions crm insert own" ON public.crm_interactions
  FOR INSERT TO authenticated WITH CHECK ((SELECT public.is_crm_user()) AND author_id = (SELECT auth.uid()));
CREATE POLICY "crm_interactions author or admin update" ON public.crm_interactions
  FOR UPDATE TO authenticated
  USING ((SELECT public.is_admin()) OR ((SELECT public.is_crm_user()) AND author_id = (SELECT auth.uid())))
  WITH CHECK ((SELECT public.is_admin()) OR ((SELECT public.is_crm_user()) AND author_id = (SELECT auth.uid())));
CREATE POLICY "crm_interactions admin delete" ON public.crm_interactions
  FOR DELETE TO authenticated USING ((SELECT public.is_admin()));

CREATE POLICY "crm_stage_events crm read" ON public.crm_stage_events
  FOR SELECT TO authenticated USING ((SELECT public.is_crm_user()));
CREATE POLICY "crm_stage_events admin delete" ON public.crm_stage_events
  FOR DELETE TO authenticated USING ((SELECT public.is_admin()));

CREATE POLICY "crm_channel_links crm read" ON public.crm_channel_links
  FOR SELECT TO authenticated USING ((SELECT public.is_crm_user()));
CREATE POLICY "crm_channel_links crm insert" ON public.crm_channel_links
  FOR INSERT TO authenticated WITH CHECK ((SELECT public.is_crm_user()));
CREATE POLICY "crm_channel_links crm update" ON public.crm_channel_links
  FOR UPDATE TO authenticated USING ((SELECT public.is_crm_user())) WITH CHECK ((SELECT public.is_crm_user()));
CREATE POLICY "crm_channel_links admin delete" ON public.crm_channel_links
  FOR DELETE TO authenticated USING ((SELECT public.is_admin()));

-- ── functions ────────────────────────────────────────────────────────────
-- Owner picker + author names. profiles RLS only shows a user their own row,
-- so the CRM reads names through here. Empty for non-CRM callers.
CREATE FUNCTION public.crm_team()
RETURNS TABLE (id uuid, full_name text, role text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT p.id, p.full_name, p.role
    FROM public.profiles p
   WHERE public.is_crm_user() AND p.role IN ('admin', 'sales')
   ORDER BY p.full_name NULLS LAST, p.id;
$$;
REVOKE EXECUTE ON FUNCTION public.crm_team() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.crm_team() TO authenticated;

-- One transaction for "log a conversation and maybe move the stage".
-- INVOKER: RLS and column grants apply to the caller as usual.
CREATE FUNCTION public.crm_log_interaction(p_prospect_id uuid, p_interaction jsonb, p_stage jsonb DEFAULT NULL)
RETURNS uuid
LANGUAGE plpgsql VOLATILE SET search_path = public AS $$
DECLARE
  v_id uuid;
  v_stage text := p_stage ->> 'stage';
BEGIN
  IF v_stage = 'signed' THEN
    RAISE EXCEPTION 'crm_use_convert' USING ERRCODE = 'check_violation';
  END IF;

  INSERT INTO public.crm_interactions (prospect_id, occurred_at, duration_minutes, channel, topics, customer_questions, notes_to_remember)
  VALUES (
    p_prospect_id,
    COALESCE((p_interaction ->> 'occurred_at')::timestamptz, now()),
    (p_interaction ->> 'duration_minutes')::smallint,
    p_interaction ->> 'channel',
    ARRAY(SELECT jsonb_array_elements_text(COALESCE(p_interaction -> 'topics', '[]'::jsonb))),
    NULLIF(btrim(p_interaction ->> 'customer_questions'), ''),
    NULLIF(btrim(p_interaction ->> 'notes_to_remember'), '')
  )
  RETURNING id INTO v_id;

  IF v_stage IS NOT NULL THEN
    UPDATE public.crm_prospects
       SET stage          = v_stage,
           appointment_at = CASE WHEN v_stage = 'appointment' THEN (p_stage ->> 'appointment_at')::timestamptz ELSE appointment_at END,
           lost_reason    = CASE WHEN v_stage = 'lost' THEN p_stage ->> 'lost_reason' END,
           lost_note      = CASE WHEN v_stage = 'lost' THEN NULLIF(btrim(p_stage ->> 'lost_note'), '') END
     WHERE id = p_prospect_id;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'crm_not_found' USING ERRCODE = 'no_data_found';
    END IF;
  END IF;

  RETURN v_id;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.crm_log_interaction(uuid, jsonb, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.crm_log_interaction(uuid, jsonb, jsonb) TO authenticated;

COMMIT;
