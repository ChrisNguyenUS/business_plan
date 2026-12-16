-- 041_crm_activity.sql
--
-- Manna CRM: follow-up tasks, customer-note history, interaction edit history,
-- per-user time zone. Spec: docs/superpowers/specs/2026-12-16-crm-activity-followups-design.md
--
--   profiles.timezone              allow-listed IANA zone, default America/Chicago;
--                                  crm_set_my_timezone(text); read from the user's own
--                                  profiles row (profiles RLS shows it)
--   crm_follow_ups                 one row per scheduled follow-up; at most one 'open'
--                                  per prospect (unique partial index). Reschedule closes
--                                  the open row as 'rescheduled' and inserts a new one.
--                                  Written only by definer functions; CRM users read.
--   crm_prospects.next_follow_up_on / next_follow_up_at
--                                  kept in step with the open follow-up by trigger
--                                  (old readers keep working); no longer writable.
--   crm_interactions               outcome + refused, invalid_number; summary; edited_by
--   crm_interaction_revisions      old row on every real edit (trigger)
--   crm_prospects.notes_updated_*  + crm_note_revisions: old notes on every change
--   crm_log_interaction            same signature; follow_up {due_at, next_action} or
--                                  legacy next_follow_up_on date (09:00 in caller's zone);
--                                  closes the open follow-up as 'done'
--
-- Nothing is removed. SECURITY DEFINER functions: REVOKE FROM PUBLIC, anon.
-- New tables: REVOKE ALL FROM PUBLIC, anon, authenticated, then grant what is listed.
-- Key lists mirror apps/crm/src/lib/crm/stages.ts (tested against this file).

BEGIN;

-- ── time zone ────────────────────────────────────────────────────────────
ALTER TABLE public.profiles
  ADD COLUMN timezone text NOT NULL DEFAULT 'America/Chicago'
    CONSTRAINT profiles_timezone_known CHECK (timezone IN ('America/Chicago', 'America/New_York', 'America/Denver', 'America/Los_Angeles', 'Asia/Ho_Chi_Minh'));

CREATE FUNCTION public.crm_set_my_timezone(p_timezone text)
RETURNS void
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT public.is_crm_user() THEN
    RAISE EXCEPTION 'not_allowed' USING ERRCODE = 'insufficient_privilege';
  END IF;
  UPDATE public.profiles SET timezone = p_timezone WHERE id = auth.uid();
END;
$$;
REVOKE EXECUTE ON FUNCTION public.crm_set_my_timezone(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.crm_set_my_timezone(text) TO authenticated;

-- ── interactions: outcomes, summary, edit history ───────────────────────
ALTER TABLE public.crm_interactions DROP CONSTRAINT crm_interactions_outcome_known;
ALTER TABLE public.crm_interactions
  ADD CONSTRAINT crm_interactions_outcome_known CHECK (outcome IN ('reached', 'no_answer', 'callback', 'refused', 'invalid_number')),
  ADD COLUMN summary   text CHECK (summary IS NULL OR char_length(summary) <= 5000),
  ADD COLUMN edited_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL;
CREATE INDEX crm_interactions_edited_by_idx ON public.crm_interactions (edited_by);

GRANT INSERT (summary) ON TABLE public.crm_interactions TO authenticated;
GRANT UPDATE (summary) ON TABLE public.crm_interactions TO authenticated;

CREATE TABLE public.crm_interaction_revisions (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  interaction_id  uuid NOT NULL REFERENCES public.crm_interactions(id) ON DELETE CASCADE,
  snapshot        jsonb NOT NULL,
  edited_by       uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  edited_at       timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX crm_interaction_revisions_interaction_idx ON public.crm_interaction_revisions (interaction_id, edited_at DESC);
CREATE INDEX crm_interaction_revisions_edited_by_idx   ON public.crm_interaction_revisions (edited_by);

-- Definer: the revisions table and edited_by have no write grant. Only a real
-- change (ignoring the bookkeeping columns) is recorded.
CREATE FUNCTION public.crm_keep_interaction_revision()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_old jsonb := to_jsonb(OLD) - 'updated_at' - 'edited_by';
BEGIN
  IF (to_jsonb(NEW) - 'updated_at' - 'edited_by') IS DISTINCT FROM v_old THEN
    INSERT INTO public.crm_interaction_revisions (interaction_id, snapshot, edited_by)
    VALUES (OLD.id, v_old, auth.uid());
    NEW.edited_by := auth.uid();
  END IF;
  RETURN NEW;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.crm_keep_interaction_revision() FROM PUBLIC, anon, authenticated;

CREATE TRIGGER crm_interactions_keep_revision
  BEFORE UPDATE ON public.crm_interactions
  FOR EACH ROW EXECUTE FUNCTION public.crm_keep_interaction_revision();

-- "Từ chối" is a conversation too: it counts as contact, like 'reached'.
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
     SET last_contacted_at = s.reached_at,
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

-- ── customer notes history ───────────────────────────────────────────────
ALTER TABLE public.crm_prospects
  ADD COLUMN notes_updated_at  timestamptz,
  ADD COLUMN notes_updated_by  uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  ADD COLUMN next_follow_up_at timestamptz;
CREATE INDEX crm_prospects_notes_updated_by_idx ON public.crm_prospects (notes_updated_by);

CREATE TABLE public.crm_note_revisions (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  prospect_id  uuid NOT NULL REFERENCES public.crm_prospects(id) ON DELETE CASCADE,
  notes        text,
  edited_by    uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  edited_at    timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX crm_note_revisions_prospect_idx  ON public.crm_note_revisions (prospect_id, edited_at DESC);
CREATE INDEX crm_note_revisions_edited_by_idx ON public.crm_note_revisions (edited_by);

-- Definer: notes_updated_* and crm_note_revisions have no write grant.
-- One revision row per change = the text before that change, with who/when changed it.
CREATE FUNCTION public.crm_keep_note_revision()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.notes IS NOT NULL THEN
      NEW.notes_updated_at := now();
      NEW.notes_updated_by := auth.uid();
    END IF;
  ELSIF NEW.notes IS DISTINCT FROM OLD.notes THEN
    INSERT INTO public.crm_note_revisions (prospect_id, notes, edited_by)
    VALUES (OLD.id, OLD.notes, auth.uid());
    NEW.notes_updated_at := now();
    NEW.notes_updated_by := auth.uid();
  END IF;
  RETURN NEW;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.crm_keep_note_revision() FROM PUBLIC, anon, authenticated;

CREATE TRIGGER crm_prospects_keep_note_revision
  BEFORE INSERT OR UPDATE OF notes ON public.crm_prospects
  FOR EACH ROW EXECUTE FUNCTION public.crm_keep_note_revision();

-- ── follow-ups ───────────────────────────────────────────────────────────
CREATE TABLE public.crm_follow_ups (
  id                     uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  prospect_id            uuid NOT NULL REFERENCES public.crm_prospects(id) ON DELETE CASCADE,
  due_at                 timestamptz NOT NULL,
  next_action            text CHECK (next_action IS NULL OR char_length(next_action) <= 200),
  assigned_to            uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  status                 text NOT NULL DEFAULT 'open',
  source_interaction_id  uuid REFERENCES public.crm_interactions(id) ON DELETE SET NULL,
  created_by             uuid DEFAULT auth.uid() REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at             timestamptz NOT NULL DEFAULT now(),
  closed_by              uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  closed_at              timestamptz,
  CONSTRAINT crm_follow_ups_status_known CHECK (status IN ('open', 'done', 'rescheduled', 'canceled')),
  CONSTRAINT crm_follow_ups_closed_has_time CHECK ((status = 'open') = (closed_at IS NULL))
);
CREATE UNIQUE INDEX crm_follow_ups_one_open_idx ON public.crm_follow_ups (prospect_id) WHERE status = 'open';
CREATE INDEX crm_follow_ups_prospect_idx     ON public.crm_follow_ups (prospect_id, created_at DESC);
CREATE INDEX crm_follow_ups_open_due_idx     ON public.crm_follow_ups (due_at) WHERE status = 'open';
CREATE INDEX crm_follow_ups_assigned_to_idx  ON public.crm_follow_ups (assigned_to);
CREATE INDEX crm_follow_ups_created_by_idx   ON public.crm_follow_ups (created_by);
CREATE INDEX crm_follow_ups_closed_by_idx    ON public.crm_follow_ups (closed_by);
CREATE INDEX crm_follow_ups_source_idx       ON public.crm_follow_ups (source_interaction_id);

-- Definer: next_follow_up_* on the prospect follow the open row (Chicago date for
-- the old date column, which existing readers treat as a Chicago calendar date).
CREATE FUNCTION public.crm_sync_next_follow_up()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_prospect uuid;
  v_due timestamptz;
BEGIN
  IF TG_OP = 'DELETE' THEN
    v_prospect := OLD.prospect_id;
  ELSE
    v_prospect := NEW.prospect_id;
  END IF;
  SELECT due_at INTO v_due FROM public.crm_follow_ups WHERE prospect_id = v_prospect AND status = 'open';
  UPDATE public.crm_prospects
     SET next_follow_up_at = v_due,
         next_follow_up_on = (v_due AT TIME ZONE 'America/Chicago')::date
   WHERE id = v_prospect
     AND (next_follow_up_at IS DISTINCT FROM v_due OR next_follow_up_on IS DISTINCT FROM (v_due AT TIME ZONE 'America/Chicago')::date);
  RETURN NULL;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.crm_sync_next_follow_up() FROM PUBLIC, anon, authenticated;

CREATE TRIGGER crm_follow_ups_sync_prospect
  AFTER INSERT OR UPDATE OR DELETE ON public.crm_follow_ups
  FOR EACH ROW EXECUTE FUNCTION public.crm_sync_next_follow_up();

-- Definer: when the owner changes, the open follow-up moves to the new owner.
CREATE FUNCTION public.crm_follow_up_follows_owner()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NEW.owner_id IS DISTINCT FROM OLD.owner_id AND NEW.owner_id IS NOT NULL THEN
    UPDATE public.crm_follow_ups SET assigned_to = NEW.owner_id
     WHERE prospect_id = NEW.id AND status = 'open';
  END IF;
  RETURN NULL;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.crm_follow_up_follows_owner() FROM PUBLIC, anon, authenticated;

CREATE TRIGGER crm_prospects_follow_up_owner
  AFTER UPDATE OF owner_id ON public.crm_prospects
  FOR EACH ROW EXECUTE FUNCTION public.crm_follow_up_follows_owner();

-- Shared by the two writers below. Not callable by anyone directly.
-- Locks the prospect row so two schedulers cannot both insert an open row.
CREATE FUNCTION public.crm_replace_follow_up(p_prospect_id uuid, p_close_as text, p_due_at timestamptz, p_next_action text, p_source uuid)
RETURNS uuid
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_owner uuid;
  v_id uuid;
BEGIN
  SELECT owner_id INTO v_owner FROM public.crm_prospects WHERE id = p_prospect_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'crm_not_found' USING ERRCODE = 'no_data_found';
  END IF;
  IF p_due_at IS NOT NULL AND (p_due_at < now() - interval '1 day' OR p_due_at > now() + interval '400 days') THEN
    RAISE EXCEPTION 'crm_follow_up_date' USING ERRCODE = 'check_violation';
  END IF;
  UPDATE public.crm_follow_ups
     SET status = p_close_as, closed_at = now(), closed_by = auth.uid()
   WHERE prospect_id = p_prospect_id AND status = 'open';
  IF p_due_at IS NULL THEN
    RETURN NULL;
  END IF;
  INSERT INTO public.crm_follow_ups (prospect_id, due_at, next_action, assigned_to, source_interaction_id)
  VALUES (p_prospect_id, p_due_at, NULLIF(btrim(p_next_action), ''), COALESCE(v_owner, auth.uid()), p_source)
  RETURNING id INTO v_id;
  RETURN v_id;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.crm_replace_follow_up(uuid, text, timestamptz, text, uuid) FROM PUBLIC, anon, authenticated;

-- "Đổi lịch" / quick follow-up. p_due_at NULL = "Không hẹn" (cancel the open one).
CREATE FUNCTION public.crm_schedule_follow_up(p_prospect_id uuid, p_due_at timestamptz, p_next_action text DEFAULT NULL)
RETURNS uuid
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT public.is_crm_user() THEN
    RAISE EXCEPTION 'not_allowed' USING ERRCODE = 'insufficient_privilege';
  END IF;
  RETURN public.crm_replace_follow_up(p_prospect_id, CASE WHEN p_due_at IS NULL THEN 'canceled' ELSE 'rescheduled' END, p_due_at, p_next_action, NULL);
END;
$$;
REVOKE EXECUTE ON FUNCTION public.crm_schedule_follow_up(uuid, timestamptz, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.crm_schedule_follow_up(uuid, timestamptz, text) TO authenticated;

-- "Hoàn thành". Never touches the stage.
CREATE FUNCTION public.crm_complete_follow_up(p_follow_up_id uuid)
RETURNS void
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT public.is_crm_user() THEN
    RAISE EXCEPTION 'not_allowed' USING ERRCODE = 'insufficient_privilege';
  END IF;
  UPDATE public.crm_follow_ups
     SET status = 'done', closed_at = now(), closed_by = auth.uid()
   WHERE id = p_follow_up_id AND status = 'open';
  IF NOT FOUND THEN
    RAISE EXCEPTION 'crm_not_found' USING ERRCODE = 'no_data_found';
  END IF;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.crm_complete_follow_up(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.crm_complete_follow_up(uuid) TO authenticated;

-- Called by crm_log_interaction (invoker) right after its insert. Only acts on an
-- interaction the caller wrote for this prospect, so calling it directly can do
-- nothing a log could not.
CREATE FUNCTION public.crm_follow_up_after_log(p_interaction_id uuid, p_due_at timestamptz, p_next_action text)
RETURNS uuid
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_prospect uuid;
BEGIN
  IF NOT public.is_crm_user() THEN
    RAISE EXCEPTION 'not_allowed' USING ERRCODE = 'insufficient_privilege';
  END IF;
  SELECT prospect_id INTO v_prospect FROM public.crm_interactions
   WHERE id = p_interaction_id AND author_id = auth.uid();
  IF NOT FOUND THEN
    RAISE EXCEPTION 'crm_not_found' USING ERRCODE = 'no_data_found';
  END IF;
  RETURN public.crm_replace_follow_up(v_prospect, 'done', p_due_at, p_next_action, p_interaction_id);
END;
$$;
REVOKE EXECUTE ON FUNCTION public.crm_follow_up_after_log(uuid, timestamptz, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.crm_follow_up_after_log(uuid, timestamptz, text) TO authenticated;

-- The date column is now derived from crm_follow_ups.
REVOKE INSERT (next_follow_up_on), UPDATE (next_follow_up_on) ON TABLE public.crm_prospects FROM authenticated;

-- ── log a conversation (same signature as 038/040) ───────────────────────
-- INVOKER: RLS and column grants apply to the caller as usual for the interaction
-- and the stage change; the follow-up goes through crm_follow_up_after_log.
CREATE OR REPLACE FUNCTION public.crm_log_interaction(p_prospect_id uuid, p_interaction jsonb, p_stage jsonb DEFAULT NULL)
RETURNS uuid
LANGUAGE plpgsql VOLATILE SET search_path = public AS $$
DECLARE
  v_id uuid;
  v_stage text := p_stage ->> 'stage';
  v_due timestamptz;
  v_date date := NULLIF(p_interaction ->> 'next_follow_up_on', '')::date;
  v_zone text;
BEGIN
  IF v_stage = 'signed' THEN
    RAISE EXCEPTION 'crm_use_convert' USING ERRCODE = 'check_violation';
  END IF;

  INSERT INTO public.crm_interactions (prospect_id, occurred_at, duration_minutes, channel, topics, customer_questions, notes_to_remember, outcome, summary)
  VALUES (
    p_prospect_id,
    COALESCE((p_interaction ->> 'occurred_at')::timestamptz, now()),
    (p_interaction ->> 'duration_minutes')::smallint,
    p_interaction ->> 'channel',
    ARRAY(SELECT jsonb_array_elements_text(COALESCE(p_interaction -> 'topics', '[]'::jsonb))),
    NULLIF(btrim(p_interaction ->> 'customer_questions'), ''),
    NULLIF(btrim(p_interaction ->> 'notes_to_remember'), ''),
    COALESCE(NULLIF(p_interaction ->> 'outcome', ''), 'reached'),
    NULLIF(btrim(p_interaction ->> 'summary'), '')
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

  v_due := NULLIF(p_interaction #>> '{follow_up,due_at}', '')::timestamptz;
  IF v_due IS NULL AND v_date IS NOT NULL THEN
    SELECT timezone INTO v_zone FROM public.profiles WHERE id = auth.uid();
    v_due := (v_date + time '09:00') AT TIME ZONE COALESCE(v_zone, 'America/Chicago');
  END IF;
  PERFORM public.crm_follow_up_after_log(v_id, v_due, p_interaction #>> '{follow_up,next_action}');

  RETURN v_id;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.crm_log_interaction(uuid, jsonb, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.crm_log_interaction(uuid, jsonb, jsonb) TO authenticated;

-- ── access ───────────────────────────────────────────────────────────────
ALTER TABLE public.crm_follow_ups            ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.crm_note_revisions        ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.crm_interaction_revisions ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.crm_follow_ups, public.crm_note_revisions, public.crm_interaction_revisions FROM PUBLIC, anon, authenticated;
GRANT ALL ON TABLE public.crm_follow_ups, public.crm_note_revisions, public.crm_interaction_revisions TO service_role;
GRANT SELECT ON TABLE public.crm_follow_ups, public.crm_note_revisions, public.crm_interaction_revisions TO authenticated;
GRANT DELETE ON TABLE public.crm_follow_ups TO authenticated;

CREATE POLICY "crm_follow_ups crm read" ON public.crm_follow_ups
  FOR SELECT TO authenticated USING ((SELECT public.is_crm_user()));
CREATE POLICY "crm_follow_ups admin delete" ON public.crm_follow_ups
  FOR DELETE TO authenticated USING ((SELECT public.is_admin()));
CREATE POLICY "crm_note_revisions crm read" ON public.crm_note_revisions
  FOR SELECT TO authenticated USING ((SELECT public.is_crm_user()));
CREATE POLICY "crm_interaction_revisions crm read" ON public.crm_interaction_revisions
  FOR SELECT TO authenticated USING ((SELECT public.is_crm_user()));

-- ── backfill ─────────────────────────────────────────────────────────────
-- Each old follow-up date becomes an open follow-up at 09:00 Chicago that day.
INSERT INTO public.crm_follow_ups (prospect_id, due_at, assigned_to, created_by)
SELECT id, (next_follow_up_on + time '09:00') AT TIME ZONE 'America/Chicago', owner_id, NULL
  FROM public.crm_prospects
 WHERE next_follow_up_on IS NOT NULL;

COMMIT;
