-- 040_crm_followup_owner.sql
--
-- Manna CRM Plan 2.1. Spec: docs/superpowers/specs/2026-12-14-eb3-sales-crm-design.md
-- §3 (follow-up) and §6 "Migration 040".
--
--   crm_interactions.outcome          reached | no_answer | callback (default reached)
--   crm_prospects.next_follow_up_on   hand-entered date; crm_log_interaction replaces it
--   crm_prospects.last_attempt_at     system column: newest occurred_at of any outcome
--   last_contacted_at                 from now on: newest occurred_at with outcome = reached
--   owner_id                          sales may claim an unowned prospect (NULL -> self) or
--                                     insert with self/NULL; any other change is admin only
--   crm_claim_prospect(uuid)          atomic claim, as the caller
--   crm_last_questions                newest customer question per prospect (invoker view)
--
-- Nothing is removed; functions and the touch trigger are replaced in place.

BEGIN;

-- ── columns ──────────────────────────────────────────────────────────────
ALTER TABLE public.crm_interactions
  ADD COLUMN outcome text NOT NULL DEFAULT 'reached'
    CONSTRAINT crm_interactions_outcome_known CHECK (outcome IN ('reached', 'no_answer', 'callback'));

ALTER TABLE public.crm_prospects
  ADD COLUMN next_follow_up_on date,
  ADD COLUMN last_attempt_at   timestamptz;

CREATE INDEX crm_prospects_next_follow_up_idx ON public.crm_prospects (next_follow_up_on);

GRANT INSERT (outcome) ON TABLE public.crm_interactions TO authenticated;
GRANT UPDATE (outcome) ON TABLE public.crm_interactions TO authenticated;
GRANT INSERT (next_follow_up_on) ON TABLE public.crm_prospects TO authenticated;
GRANT UPDATE (next_follow_up_on) ON TABLE public.crm_prospects TO authenticated;

-- Existing rows were all real conversations (outcome defaulted to reached).
UPDATE public.crm_prospects p
   SET last_attempt_at = s.attempt_at
  FROM (SELECT prospect_id, max(occurred_at) AS attempt_at FROM public.crm_interactions GROUP BY prospect_id) s
 WHERE p.id = s.prospect_id;

-- ── contact vs attempt ───────────────────────────────────────────────────
-- Definer: neither column is granted to authenticated.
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
    FROM (SELECT max(occurred_at) FILTER (WHERE outcome = 'reached') AS reached_at,
                 max(occurred_at) AS attempt_at
            FROM public.crm_interactions
           WHERE prospect_id = v_prospect) s
   WHERE p.id = v_prospect;
  RETURN NULL;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.crm_touch_last_contacted() FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE TRIGGER crm_interactions_touch_prospect
  AFTER INSERT OR UPDATE OF occurred_at, outcome OR DELETE ON public.crm_interactions
  FOR EACH ROW EXECUTE FUNCTION public.crm_touch_last_contacted();

-- ── log a conversation (same signature as 038) ───────────────────────────
-- INVOKER: RLS and column grants apply to the caller as usual. Every call
-- replaces next_follow_up_on (absent = clear: this contact handled it).
CREATE OR REPLACE FUNCTION public.crm_log_interaction(p_prospect_id uuid, p_interaction jsonb, p_stage jsonb DEFAULT NULL)
RETURNS uuid
LANGUAGE plpgsql VOLATILE SET search_path = public AS $$
DECLARE
  v_id uuid;
  v_stage text := p_stage ->> 'stage';
BEGIN
  IF v_stage = 'signed' THEN
    RAISE EXCEPTION 'crm_use_convert' USING ERRCODE = 'check_violation';
  END IF;

  INSERT INTO public.crm_interactions (prospect_id, occurred_at, duration_minutes, channel, topics, customer_questions, notes_to_remember, outcome)
  VALUES (
    p_prospect_id,
    COALESCE((p_interaction ->> 'occurred_at')::timestamptz, now()),
    (p_interaction ->> 'duration_minutes')::smallint,
    p_interaction ->> 'channel',
    ARRAY(SELECT jsonb_array_elements_text(COALESCE(p_interaction -> 'topics', '[]'::jsonb))),
    NULLIF(btrim(p_interaction ->> 'customer_questions'), ''),
    NULLIF(btrim(p_interaction ->> 'notes_to_remember'), ''),
    COALESCE(NULLIF(p_interaction ->> 'outcome', ''), 'reached')
  )
  RETURNING id INTO v_id;

  UPDATE public.crm_prospects
     SET next_follow_up_on = NULLIF(p_interaction ->> 'next_follow_up_on', '')::date,
         stage          = COALESCE(v_stage, stage),
         appointment_at = CASE WHEN v_stage = 'appointment' THEN (p_stage ->> 'appointment_at')::timestamptz ELSE appointment_at END,
         lost_reason    = CASE WHEN v_stage IS NULL THEN lost_reason WHEN v_stage = 'lost' THEN p_stage ->> 'lost_reason' END,
         lost_note      = CASE WHEN v_stage IS NULL THEN lost_note WHEN v_stage = 'lost' THEN NULLIF(btrim(p_stage ->> 'lost_note'), '') END
   WHERE id = p_prospect_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'crm_not_found' USING ERRCODE = 'no_data_found';
  END IF;

  RETURN v_id;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.crm_log_interaction(uuid, jsonb, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.crm_log_interaction(uuid, jsonb, jsonb) TO authenticated;

-- ── owner rules ──────────────────────────────────────────────────────────
-- INVOKER trigger. No JWT (SQL editor, service_role) and admins are not limited,
-- so the runbook's "reassign before offboarding" SQL keeps working.
CREATE FUNCTION public.crm_guard_owner()
RETURNS trigger
LANGUAGE plpgsql SET search_path = public AS $$
DECLARE
  v_me uuid := auth.uid();
BEGIN
  IF v_me IS NULL OR public.is_admin() THEN
    RETURN NEW;
  END IF;
  IF TG_OP = 'INSERT' THEN
    IF NEW.owner_id IS NOT NULL AND NEW.owner_id <> v_me THEN
      RAISE EXCEPTION 'crm_owner_admin_only' USING ERRCODE = 'insufficient_privilege';
    END IF;
  ELSIF NEW.owner_id IS DISTINCT FROM OLD.owner_id
        AND NOT (OLD.owner_id IS NULL AND NEW.owner_id = v_me) THEN
    RAISE EXCEPTION 'crm_owner_admin_only' USING ERRCODE = 'insufficient_privilege';
  END IF;
  RETURN NEW;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.crm_guard_owner() FROM PUBLIC, anon, authenticated;

CREATE TRIGGER crm_prospects_guard_owner
  BEFORE INSERT OR UPDATE OF owner_id ON public.crm_prospects
  FOR EACH ROW EXECUTE FUNCTION public.crm_guard_owner();

-- One UPDATE ... WHERE owner_id IS NULL: of two concurrent claims the second
-- re-checks the row after the first commits, matches nothing and gets
-- crm_already_claimed.
CREATE FUNCTION public.crm_claim_prospect(p_prospect_id uuid)
RETURNS void
LANGUAGE plpgsql VOLATILE SET search_path = public AS $$
BEGIN
  IF NOT public.is_crm_user() THEN
    RAISE EXCEPTION 'not_allowed' USING ERRCODE = 'insufficient_privilege';
  END IF;
  UPDATE public.crm_prospects SET owner_id = auth.uid()
   WHERE id = p_prospect_id AND owner_id IS NULL;
  IF FOUND THEN
    RETURN;
  END IF;
  IF EXISTS (SELECT 1 FROM public.crm_prospects WHERE id = p_prospect_id) THEN
    RAISE EXCEPTION 'crm_already_claimed' USING ERRCODE = 'check_violation';
  END IF;
  RAISE EXCEPTION 'crm_not_found' USING ERRCODE = 'no_data_found';
END;
$$;
REVOKE EXECUTE ON FUNCTION public.crm_claim_prospect(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.crm_claim_prospect(uuid) TO authenticated;

-- ── newest question per prospect ─────────────────────────────────────────
-- security_invoker: crm_interactions RLS (is_crm_user) applies to the reader.
CREATE VIEW public.crm_last_questions WITH (security_invoker = true) AS
  SELECT DISTINCT ON (i.prospect_id) i.prospect_id, i.customer_questions, i.occurred_at
    FROM public.crm_interactions i
   WHERE i.customer_questions IS NOT NULL
   ORDER BY i.prospect_id, i.occurred_at DESC, i.created_at DESC;
REVOKE ALL ON TABLE public.crm_last_questions FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.crm_last_questions TO authenticated;
GRANT ALL ON TABLE public.crm_last_questions TO service_role;

COMMIT;
