-- 026_eb3_portal_slice_a.sql
--
-- EB-3 client portal, slice A. Spec: docs/superpowers/specs/2026-12-06-eb3-portal-slice-a-design.md
--
--   1. stages: + ds260_submitted, dq, interview_scheduled (consular path);
--      consular_interview now means "interview completed"
--   2. eb3_events: kind milestone_update (staff-only audit), milestone_stage;
--      stage changes become client-visible (old rows too)
--   3. eb3_milestones: per-milestone overlay (flag, date, client note, internal note)
--   4. eb3_cases: employment, PERM, USCIS, NVC and consular columns
--   5. portal_my_services(): the same safe-fields-only function, now with the
--      EB-3 case facts, client-safe milestones and dependent count
--
-- Staff + admin only for every table. Clients read through the RPC alone, and
-- the RPC never selects internal_note.

BEGIN;

-- ── 1. stages ────────────────────────────────────────────────────────────
ALTER TABLE public.eb3_cases DROP CONSTRAINT eb3_cases_stage_known;
ALTER TABLE public.eb3_cases DROP CONSTRAINT eb3_cases_stage_on_path;

-- A case at the old consular_interview was heading to its interview: keep that
-- meaning. Skip the triggers so this does not write fake history lines.
ALTER TABLE public.eb3_cases DISABLE TRIGGER eb3_cases_log_stage;
ALTER TABLE public.eb3_cases DISABLE TRIGGER eb3_cases_touch;
UPDATE public.eb3_cases SET stage = 'interview_scheduled' WHERE stage = 'consular_interview';
ALTER TABLE public.eb3_cases ENABLE TRIGGER eb3_cases_touch;
ALTER TABLE public.eb3_cases ENABLE TRIGGER eb3_cases_log_stage;
UPDATE public.eb3_events SET to_stage = 'interview_scheduled' WHERE to_stage = 'consular_interview';
-- Events that LEFT the old consular_interview carry it in from_stage; relabel them
-- too so each event's from_stage keeps matching the previous event's to_stage.
UPDATE public.eb3_events SET from_stage = 'interview_scheduled' WHERE from_stage = 'consular_interview';

ALTER TABLE public.eb3_cases
  ADD CONSTRAINT eb3_cases_stage_known CHECK (stage IN ('screening', 'contract', 'employer_match', 'perm_filed', 'perm_approved', 'i140_filed', 'i140_approved', 'waiting_pd', 'nvc', 'ds260_submitted', 'dq', 'interview_scheduled', 'consular_interview', 'visa_issued', 'entered_us', 'i485_filed', 'biometrics_interview', 'green_card', 'on_hold', 'cancelled')),
  ADD CONSTRAINT eb3_cases_stage_on_path CHECK (
    (stage NOT IN ('nvc', 'ds260_submitted', 'dq', 'interview_scheduled', 'consular_interview', 'visa_issued', 'entered_us') OR path = 'vn_consular')
    AND (stage NOT IN ('i485_filed', 'biometrics_interview', 'green_card') OR path = 'us_aos')
  );

-- ── 2. events ────────────────────────────────────────────────────────────
ALTER TABLE public.eb3_events DROP CONSTRAINT IF EXISTS eb3_events_kind_check;
ALTER TABLE public.eb3_events DROP CONSTRAINT eb3_events_shape;
ALTER TABLE public.eb3_events ADD COLUMN milestone_stage text;
ALTER TABLE public.eb3_events
  ADD CONSTRAINT eb3_events_kind_check CHECK (kind IN ('stage_change', 'note', 'milestone_update')),
  ADD CONSTRAINT eb3_events_milestone_stage_known CHECK (milestone_stage IS NULL OR milestone_stage IN ('screening', 'contract', 'employer_match', 'perm_filed', 'perm_approved', 'i140_filed', 'i140_approved', 'nvc', 'ds260_submitted', 'dq', 'interview_scheduled', 'consular_interview', 'visa_issued', 'entered_us', 'i485_filed', 'biometrics_interview', 'green_card')),
  ADD CONSTRAINT eb3_events_shape CHECK (
    (kind = 'stage_change' AND to_stage IS NOT NULL AND body IS NULL AND milestone_stage IS NULL)
    OR (kind = 'note' AND from_stage IS NULL AND to_stage IS NULL AND milestone_stage IS NULL AND char_length(btrim(body)) > 0)
    OR (kind = 'milestone_update' AND from_stage IS NULL AND to_stage IS NULL AND milestone_stage IS NOT NULL AND char_length(btrim(body)) > 0 AND NOT client_visible)
  );

-- The client tracker shows moves between stages; only notes stay opt-in.
UPDATE public.eb3_events SET client_visible = true WHERE kind = 'stage_change';

CREATE OR REPLACE FUNCTION public.eb3_cases_log_stage()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  IF TG_OP = 'INSERT' OR NEW.stage IS DISTINCT FROM OLD.stage THEN
    INSERT INTO public.eb3_events (eb3_case_id, kind, from_stage, to_stage, client_visible)
    VALUES (NEW.id, 'stage_change', CASE WHEN TG_OP = 'UPDATE' THEN OLD.stage END, NEW.stage, true);
  END IF;
  RETURN NULL;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.eb3_cases_log_stage() FROM PUBLIC, anon, authenticated;

-- ── 3. milestone overlay ─────────────────────────────────────────────────
CREATE TABLE public.eb3_milestones (
  eb3_case_id    uuid NOT NULL REFERENCES public.eb3_cases(id) ON DELETE CASCADE,
  stage          text NOT NULL CHECK (stage IN ('screening', 'contract', 'employer_match', 'perm_filed', 'perm_approved', 'i140_filed', 'i140_approved', 'nvc', 'ds260_submitted', 'dq', 'interview_scheduled', 'consular_interview', 'visa_issued', 'entered_us', 'i485_filed', 'biometrics_interview', 'green_card')),
  flag           text CHECK (flag IS NULL OR flag IN ('waiting_government', 'action_required', 'on_hold', 'not_applicable')),
  completed_on   date,
  client_note    text CHECK (client_note IS NULL OR char_length(client_note) <= 2000),
  internal_note  text CHECK (internal_note IS NULL OR char_length(internal_note) <= 2000),
  updated_by     uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  updated_at     timestamptz NOT NULL DEFAULT now(),
  -- moves only when flag / completed_on / client_note change; the portal dates
  -- milestones by this, so an internal-note edit never surfaces to the client
  client_updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (eb3_case_id, stage)
);

CREATE INDEX eb3_milestones_updated_by_idx ON public.eb3_milestones (updated_by);

CREATE FUNCTION public.eb3_milestones_touch()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  NEW.updated_at := now();
  NEW.updated_by := auth.uid();
  IF TG_OP = 'INSERT' THEN
    NEW.client_updated_at := now();
  ELSIF NEW.flag IS DISTINCT FROM OLD.flag
     OR NEW.completed_on IS DISTINCT FROM OLD.completed_on
     OR NEW.client_note IS DISTINCT FROM OLD.client_note THEN
    NEW.client_updated_at := now();
  ELSE
    NEW.client_updated_at := OLD.client_updated_at;
  END IF;
  RETURN NEW;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.eb3_milestones_touch() FROM PUBLIC, anon, authenticated;

CREATE TRIGGER eb3_milestones_touch
  BEFORE INSERT OR UPDATE ON public.eb3_milestones
  FOR EACH ROW EXECUTE FUNCTION public.eb3_milestones_touch();

ALTER TABLE public.eb3_milestones ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.eb3_milestones FROM anon, PUBLIC, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.eb3_milestones TO authenticated;

CREATE POLICY "eb3_milestones staff read" ON public.eb3_milestones
  FOR SELECT TO authenticated USING ((SELECT public.is_staff_or_admin()));
CREATE POLICY "eb3_milestones staff insert" ON public.eb3_milestones
  FOR INSERT TO authenticated WITH CHECK ((SELECT public.is_staff_or_admin()));
CREATE POLICY "eb3_milestones staff update" ON public.eb3_milestones
  FOR UPDATE TO authenticated
  USING ((SELECT public.is_staff_or_admin())) WITH CHECK ((SELECT public.is_staff_or_admin()));
CREATE POLICY "eb3_milestones admin delete" ON public.eb3_milestones
  FOR DELETE TO authenticated USING ((SELECT public.is_admin()));

-- ── 4. case columns (all optional) ───────────────────────────────────────
ALTER TABLE public.eb3_cases
  ADD COLUMN employer_address     text CHECK (employer_address IS NULL OR char_length(employer_address) <= 200),
  ADD COLUMN employer_city        text CHECK (employer_city IS NULL OR char_length(employer_city) <= 100),
  ADD COLUMN employer_zip         text CHECK (employer_zip IS NULL OR char_length(employer_zip) <= 20),
  ADD COLUMN work_location        text CHECK (work_location IS NULL OR char_length(work_location) <= 200),
  ADD COLUMN work_schedule        text CHECK (work_schedule IS NULL OR char_length(work_schedule) <= 100),
  ADD COLUMN hours_per_week       numeric(5,2) CHECK (hours_per_week IS NULL OR (hours_per_week > 0 AND hours_per_week <= 168)),
  ADD COLUMN soc_code             text CHECK (soc_code IS NULL OR char_length(soc_code) <= 20),
  ADD COLUMN job_description      text CHECK (job_description IS NULL OR char_length(job_description) <= 5000),
  ADD COLUMN employer_matched_on  date,
  ADD COLUMN perm_case_number     text CHECK (perm_case_number IS NULL OR char_length(perm_case_number) <= 40),
  ADD COLUMN eta9089_filed_on     date,
  ADD COLUMN perm_expires_on      date,
  ADD COLUMN perm_status          text CHECK (perm_status IS NULL OR char_length(perm_status) <= 200),
  ADD COLUMN uscis_status         text CHECK (uscis_status IS NULL OR char_length(uscis_status) <= 200),
  ADD COLUMN i140_notice_on       date,
  ADD COLUMN nvc_created_on       date,
  ADD COLUMN nvc_invoice_id       text CHECK (nvc_invoice_id IS NULL OR char_length(nvc_invoice_id) <= 40),
  ADD COLUMN ds260_status         text CHECK (ds260_status IS NULL OR char_length(ds260_status) <= 200),
  ADD COLUMN dq_on                date,
  ADD COLUMN embassy              text CHECK (embassy IS NULL OR char_length(embassy) <= 120),
  ADD COLUMN interview_on         date,
  ADD COLUMN interview_status     text CHECK (interview_status IS NULL OR char_length(interview_status) <= 200),
  ADD COLUMN visa_issued_on       date;

-- ── 5. portal read path ──────────────────────────────────────────────────
-- Same function as 025 plus the EB-3 facts. Wage is shown (the staff card says
-- "The client will be able to see this"); fees and internal notes never are.
CREATE OR REPLACE FUNCTION public.portal_my_services()
RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  WITH mine AS (
    SELECT c.id, c.first_name FROM public.clients c WHERE c.user_id = auth.uid()
  )
  SELECT jsonb_build_object(
    'clients', coalesce((
      SELECT jsonb_agg(jsonb_build_object('id', m.id, 'first_name', m.first_name) ORDER BY m.first_name)
        FROM mine m), '[]'::jsonb),
    'jobs', coalesce((
      SELECT jsonb_agg(jsonb_build_object(
               'id', j.id,
               'service_type', j.service_type,
               'template_key', j.template_key,
               'title_en', t.title_en,
               'title_vi', t.title_vi,
               'status', j.status,
               'updated_at', j.updated_at,
               'steps', coalesce((
                 SELECT jsonb_agg(jsonb_build_object(
                          'id', s.id, 'position', s.position,
                          'title_en', s.title_en, 'title_vi', s.title_vi,
                          'owner', s.owner, 'status', s.status, 'client_note', s.client_note)
                        ORDER BY s.position)
                   FROM public.job_steps s
                  WHERE s.job_id = j.id AND s.client_visible), '[]'::jsonb))
             ORDER BY j.updated_at DESC)
        FROM public.jobs j
        LEFT JOIN public.job_templates t ON t.key = j.template_key
       WHERE j.client_id IN (SELECT id FROM mine)), '[]'::jsonb),
    'eb3', coalesce((
      SELECT jsonb_agg(jsonb_build_object(
               'id', x.id,
               'stage', x.stage,
               'path', x.path,
               'priority_date', x.priority_date,
               'employer_name', x.employer_name,
               'job_title', x.job_title,
               'stage_changed_at', x.stage_changed_at,
               'updated_at', x.updated_at,
               'employer_state', x.employer_state,
               'employer_address', x.employer_address,
               'employer_city', x.employer_city,
               'employer_zip', x.employer_zip,
               'work_location', x.work_location,
               'work_schedule', x.work_schedule,
               'hours_per_week', x.hours_per_week,
               'wage_amount', x.wage_amount,
               'wage_unit', x.wage_unit,
               'soc_code', x.soc_code,
               'job_description', x.job_description,
               'employer_matched_on', x.employer_matched_on,
               'perm_case_number', x.perm_case_number,
               'perm_status', x.perm_status,
               'eta9089_filed_on', x.eta9089_filed_on,
               'perm_filed_on', x.perm_filed_on,
               'perm_approved_on', x.perm_approved_on,
               'perm_expires_on', x.perm_expires_on,
               'i140_receipt', x.i140_receipt,
               'uscis_status', x.uscis_status,
               'i140_filed_on', x.i140_filed_on,
               'i140_approved_on', x.i140_approved_on,
               'i140_notice_on', x.i140_notice_on,
               'i485_receipt', x.i485_receipt,
               'nvc_case_number', x.nvc_case_number,
               'nvc_created_on', x.nvc_created_on,
               'nvc_invoice_id', x.nvc_invoice_id,
               'ds260_status', x.ds260_status,
               'dq_on', x.dq_on,
               'embassy', x.embassy,
               'interview_on', x.interview_on,
               'interview_status', x.interview_status,
               'visa_issued_on', x.visa_issued_on,
               'dependents_count', (SELECT count(*) FROM public.eb3_dependents d WHERE d.eb3_case_id = x.id),
               'milestones', coalesce((
                 SELECT jsonb_agg(jsonb_build_object(
                          'stage', m.stage, 'flag', m.flag, 'completed_on', m.completed_on,
                          'client_note', m.client_note, 'updated_at', m.client_updated_at)
                        ORDER BY m.client_updated_at)
                   FROM public.eb3_milestones m
                  WHERE m.eb3_case_id = x.id
                    AND (m.flag IS NOT NULL OR m.completed_on IS NOT NULL OR m.client_note IS NOT NULL)), '[]'::jsonb),
               'events', coalesce((
                 SELECT jsonb_agg(jsonb_build_object(
                          'kind', e.kind, 'from_stage', e.from_stage, 'to_stage', e.to_stage,
                          'body', e.body, 'created_at', e.created_at)
                        ORDER BY e.created_at DESC)
                   FROM public.eb3_events e
                  WHERE e.eb3_case_id = x.id AND e.client_visible), '[]'::jsonb))
             ORDER BY x.created_at DESC)
        FROM public.eb3_cases x
       WHERE x.client_id IN (SELECT id FROM mine)), '[]'::jsonb),
    'cases', coalesce((
      SELECT jsonb_agg(jsonb_build_object(
               'id', k.id,
               'case_type', k.case_type,
               'status', k.status,
               'forms', coalesce((
                 SELECT jsonb_agg(jsonb_build_object(
                          'form_type', f.form_type, 'receipt_number', f.receipt_number,
                          'current_uscis_status', f.current_uscis_status, 'last_checked_at', f.last_checked_at)
                        ORDER BY f.form_type)
                   FROM public.case_forms f
                  WHERE f.case_id = k.id), '[]'::jsonb))
             ORDER BY k.created_at DESC)
        FROM public.cases k
       WHERE k.primary_client_id IN (SELECT id FROM mine)
          OR k.secondary_client_id IN (SELECT id FROM mine)), '[]'::jsonb)
  );
$$;
REVOKE ALL ON FUNCTION public.portal_my_services() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.portal_my_services() TO authenticated;

COMMIT;
