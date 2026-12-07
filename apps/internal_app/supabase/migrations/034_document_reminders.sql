-- 034_document_reminders.sql
--
-- Client portal, slice F4: staff email the client about outstanding documents.
-- Spec: docs/superpowers/specs/2026-12-07-client-portal-slice-f4-document-reminder-email-design.md
--
-- One append-only log row per reminder (sent or failed), for exactly one EB-3
-- case or one service (job). EB-3 rows are for staff, job rows for admins only
-- (jobs are admin-only since 010). Clients never read this table.

BEGIN;

CREATE TABLE public.document_reminders (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  eb3_case_id uuid REFERENCES public.eb3_cases(id) ON DELETE CASCADE,
  job_id      uuid REFERENCES public.jobs(id) ON DELETE CASCADE,
  to_email    text NOT NULL CHECK (char_length(to_email) BETWEEN 3 AND 320),
  language    text NOT NULL CHECK (language IN ('vi', 'en')),
  subject     text NOT NULL CHECK (char_length(btrim(subject)) BETWEEN 1 AND 200),
  body        text NOT NULL CHECK (char_length(btrim(body)) BETWEEN 1 AND 10000),
  status      text NOT NULL CHECK (status IN ('sent', 'failed')),
  error       text CHECK (error IS NULL OR char_length(error) <= 500),
  created_by  uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at  timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT document_reminders_one_thread CHECK (num_nonnulls(eb3_case_id, job_id) = 1),
  CONSTRAINT document_reminders_error_shape CHECK (status = 'failed' OR error IS NULL)
);

CREATE INDEX document_reminders_case_idx ON public.document_reminders (eb3_case_id, created_at DESC);
CREATE INDEX document_reminders_job_idx ON public.document_reminders (job_id, created_at DESC);
CREATE INDEX document_reminders_created_by_idx ON public.document_reminders (created_by);

-- The author and time come from the database, not from the caller.
CREATE FUNCTION public.document_reminders_stamp()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  NEW.created_by := coalesce(auth.uid(), NEW.created_by);
  NEW.created_at := now();
  RETURN NEW;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.document_reminders_stamp() FROM PUBLIC, anon, authenticated;

CREATE TRIGGER document_reminders_stamp
  BEFORE INSERT ON public.document_reminders
  FOR EACH ROW EXECUTE FUNCTION public.document_reminders_stamp();

ALTER TABLE public.document_reminders ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.document_reminders FROM anon, PUBLIC, authenticated;
GRANT SELECT, INSERT ON TABLE public.document_reminders TO authenticated;

CREATE POLICY "document_reminders staff read" ON public.document_reminders
  FOR SELECT TO authenticated USING ((eb3_case_id IS NOT NULL AND (SELECT public.is_staff_or_admin())) OR (job_id IS NOT NULL AND (SELECT public.is_admin())));
CREATE POLICY "document_reminders staff insert" ON public.document_reminders
  FOR INSERT TO authenticated WITH CHECK ((eb3_case_id IS NOT NULL AND (SELECT public.is_staff_or_admin())) OR (job_id IS NOT NULL AND (SELECT public.is_admin())));

COMMIT;
