-- 021_eb3_cases.sql
--
-- EB-3 section (internal app redesign, part 2/5). Spec:
-- docs/superpowers/specs/2026-12-03-internal-app-eb3-design.md
--
--   staff + admin  eb3_cases       SELECT / INSERT / UPDATE
--                  eb3_events      SELECT / INSERT (history: nobody UPDATEs)
--                  eb3_dependents  SELECT / INSERT / UPDATE / DELETE
--   admin          DELETE eb3_cases, eb3_events
--   anyone else    nothing. N400 end-users are `authenticated` too, so every
--                  policy calls is_staff_or_admin() (lesson of 009).
--
-- Stage keys mirror src/lib/eb3/stages.ts; __tests__/lib/eb3/migration.test.ts
-- keeps them equal. A trigger writes the Timeline row of every stage change, so
-- a stage can never change without its history line.
-- payments: policies of 016 unchanged (staff log as themselves, admin edits).

BEGIN;

CREATE TABLE public.eb3_cases (
  id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  client_id         uuid NOT NULL REFERENCES public.clients(id) ON DELETE RESTRICT,
  stage             text NOT NULL DEFAULT 'screening',
  path              text NOT NULL DEFAULT 'vn_consular' CHECK (path IN ('vn_consular', 'us_aos')),
  visa_category     text NOT NULL DEFAULT 'EB3_OW' CHECK (visa_category IN ('EB3_OW', 'EB3')),
  priority_date     date,
  perm_filed_on     date,
  perm_approved_on  date,
  i140_receipt      text CHECK (i140_receipt IS NULL OR char_length(i140_receipt) <= 40),
  i140_filed_on     date,
  i140_approved_on  date,
  i485_receipt      text CHECK (i485_receipt IS NULL OR char_length(i485_receipt) <= 40),
  nvc_case_number   text CHECK (nvc_case_number IS NULL OR char_length(nvc_case_number) <= 40),
  employer_name     text CHECK (employer_name IS NULL OR char_length(employer_name) <= 200),
  employer_state    text CHECK (employer_state IS NULL OR char_length(employer_state) <= 60),
  job_title         text CHECK (job_title IS NULL OR char_length(job_title) <= 200),
  wage_amount       numeric(10,2) CHECK (wage_amount IS NULL OR wage_amount >= 0),
  wage_unit         text CHECK (wage_unit IS NULL OR wage_unit IN ('hour', 'year')),
  fee_total         numeric(10,2) CHECK (fee_total IS NULL OR fee_total >= 0),
  stage_changed_at  timestamptz NOT NULL DEFAULT now(),
  created_by        uuid DEFAULT auth.uid() REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at        timestamptz NOT NULL DEFAULT now(),
  updated_at        timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT eb3_cases_stage_known CHECK (stage IN ('screening', 'contract', 'employer_match', 'perm_filed', 'perm_approved', 'i140_filed', 'i140_approved', 'waiting_pd', 'nvc', 'consular_interview', 'visa_issued', 'entered_us', 'i485_filed', 'biometrics_interview', 'green_card', 'on_hold', 'cancelled')),
  CONSTRAINT eb3_cases_stage_on_path CHECK (
    (stage NOT IN ('nvc', 'consular_interview', 'visa_issued', 'entered_us') OR path = 'vn_consular')
    AND (stage NOT IN ('i485_filed', 'biometrics_interview', 'green_card') OR path = 'us_aos')
  )
);

CREATE INDEX eb3_cases_client_id_idx  ON public.eb3_cases (client_id);
CREATE INDEX eb3_cases_stage_idx      ON public.eb3_cases (stage);
CREATE INDEX eb3_cases_created_by_idx ON public.eb3_cases (created_by);

CREATE TABLE public.eb3_events (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  eb3_case_id     uuid NOT NULL REFERENCES public.eb3_cases(id) ON DELETE CASCADE,
  kind            text NOT NULL CHECK (kind IN ('stage_change', 'note')),
  from_stage      text,
  to_stage        text,
  body            text CHECK (body IS NULL OR char_length(body) <= 5000),
  -- For the future client tracking page: only rows marked here are shown.
  client_visible  boolean NOT NULL DEFAULT false,
  author_id       uuid DEFAULT auth.uid() REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at      timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT eb3_events_shape CHECK (
    (kind = 'stage_change' AND to_stage IS NOT NULL AND body IS NULL)
    OR (kind = 'note' AND from_stage IS NULL AND to_stage IS NULL AND char_length(btrim(body)) > 0)
  )
);

CREATE INDEX eb3_events_case_created_idx ON public.eb3_events (eb3_case_id, created_at DESC);
CREATE INDEX eb3_events_author_id_idx    ON public.eb3_events (author_id);

CREATE TABLE public.eb3_dependents (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  eb3_case_id    uuid NOT NULL REFERENCES public.eb3_cases(id) ON DELETE CASCADE,
  full_name      text NOT NULL CHECK (char_length(btrim(full_name)) BETWEEN 1 AND 200),
  relation       text NOT NULL CHECK (relation IN ('spouse', 'child')),
  date_of_birth  date,
  client_id      uuid REFERENCES public.clients(id) ON DELETE SET NULL,
  created_at     timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX eb3_dependents_case_idx      ON public.eb3_dependents (eb3_case_id);
CREATE INDEX eb3_dependents_client_id_idx ON public.eb3_dependents (client_id);

-- Payments stay on record when an EB-3 case is deleted.
ALTER TABLE public.payments
  ADD COLUMN eb3_case_id uuid CONSTRAINT payments_eb3_case_id_fkey REFERENCES public.eb3_cases(id) ON DELETE SET NULL;
CREATE INDEX payments_eb3_case_id_idx ON public.payments (eb3_case_id);

-- ── triggers ─────────────────────────────────────────────────────────────
CREATE FUNCTION public.eb3_cases_touch()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  NEW.updated_at := now();
  IF NEW.stage IS DISTINCT FROM OLD.stage THEN
    NEW.stage_changed_at := now();
  END IF;
  RETURN NEW;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.eb3_cases_touch() FROM PUBLIC, anon, authenticated;

CREATE TRIGGER eb3_cases_touch
  BEFORE UPDATE ON public.eb3_cases
  FOR EACH ROW EXECUTE FUNCTION public.eb3_cases_touch();

-- SECURITY INVOKER: the caller is staff/admin, whose eb3_events INSERT policy
-- lets the row through; author_id defaults to auth.uid().
CREATE FUNCTION public.eb3_cases_log_stage()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  IF TG_OP = 'INSERT' OR NEW.stage IS DISTINCT FROM OLD.stage THEN
    INSERT INTO public.eb3_events (eb3_case_id, kind, from_stage, to_stage)
    VALUES (NEW.id, 'stage_change', CASE WHEN TG_OP = 'UPDATE' THEN OLD.stage END, NEW.stage);
  END IF;
  RETURN NULL;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.eb3_cases_log_stage() FROM PUBLIC, anon, authenticated;

CREATE TRIGGER eb3_cases_log_stage
  AFTER INSERT OR UPDATE OF stage ON public.eb3_cases
  FOR EACH ROW EXECUTE FUNCTION public.eb3_cases_log_stage();

-- ── access ───────────────────────────────────────────────────────────────
ALTER TABLE public.eb3_cases      ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.eb3_events     ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.eb3_dependents ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.eb3_cases, public.eb3_events, public.eb3_dependents FROM anon, PUBLIC;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.eb3_cases, public.eb3_dependents TO authenticated;
GRANT SELECT, INSERT, DELETE ON TABLE public.eb3_events TO authenticated;

CREATE POLICY "eb3_cases staff read" ON public.eb3_cases
  FOR SELECT TO authenticated USING ((SELECT public.is_staff_or_admin()));
CREATE POLICY "eb3_cases staff insert" ON public.eb3_cases
  FOR INSERT TO authenticated WITH CHECK ((SELECT public.is_staff_or_admin()));
CREATE POLICY "eb3_cases staff update" ON public.eb3_cases
  FOR UPDATE TO authenticated
  USING ((SELECT public.is_staff_or_admin())) WITH CHECK ((SELECT public.is_staff_or_admin()));
CREATE POLICY "eb3_cases admin delete" ON public.eb3_cases
  FOR DELETE TO authenticated USING ((SELECT public.is_admin()));

CREATE POLICY "eb3_events staff read" ON public.eb3_events
  FOR SELECT TO authenticated USING ((SELECT public.is_staff_or_admin()));
CREATE POLICY "eb3_events staff insert" ON public.eb3_events
  FOR INSERT TO authenticated WITH CHECK ((SELECT public.is_staff_or_admin()));
CREATE POLICY "eb3_events admin delete" ON public.eb3_events
  FOR DELETE TO authenticated USING ((SELECT public.is_admin()));

CREATE POLICY "eb3_dependents staff read" ON public.eb3_dependents
  FOR SELECT TO authenticated USING ((SELECT public.is_staff_or_admin()));
CREATE POLICY "eb3_dependents staff insert" ON public.eb3_dependents
  FOR INSERT TO authenticated WITH CHECK ((SELECT public.is_staff_or_admin()));
CREATE POLICY "eb3_dependents staff update" ON public.eb3_dependents
  FOR UPDATE TO authenticated
  USING ((SELECT public.is_staff_or_admin())) WITH CHECK ((SELECT public.is_staff_or_admin()));
CREATE POLICY "eb3_dependents staff delete" ON public.eb3_dependents
  FOR DELETE TO authenticated USING ((SELECT public.is_staff_or_admin()));

COMMIT;
