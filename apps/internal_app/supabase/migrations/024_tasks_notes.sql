-- 024_tasks_notes.sql
--
-- Part 4 of the internal app redesign (spec 2026-12-04-internal-app-tasks-notes-design.md):
--   tasks        : personal to-dos, optionally on one Case / Client / EB-3 case; only the owner sees them
--   record_notes : dated notes on a Case or Client (EB-3 notes stay in eb3_events)
--   notify_due_tasks() : called by the app layout; one bell row per task per due date
--
-- Supabase default privileges give `authenticated` ALL on new tables, and N400
-- end-users are `authenticated` too, so every right is revoked first and only
-- what the policies use is granted back.

BEGIN;

CREATE TABLE public.tasks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id uuid NOT NULL DEFAULT auth.uid() REFERENCES public.profiles(id) ON DELETE CASCADE,
  title text NOT NULL CONSTRAINT tasks_title_length CHECK (char_length(btrim(title)) BETWEEN 1 AND 200),
  due_on date,
  done_at timestamptz,
  case_id uuid CONSTRAINT tasks_case_id_fkey REFERENCES public.cases(id) ON DELETE CASCADE,
  client_id uuid CONSTRAINT tasks_client_id_fkey REFERENCES public.clients(id) ON DELETE CASCADE,
  eb3_case_id uuid CONSTRAINT tasks_eb3_case_id_fkey REFERENCES public.eb3_cases(id) ON DELETE CASCADE,
  notified_on date,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT tasks_one_record CHECK (num_nonnulls(case_id, client_id, eb3_case_id) <= 1)
);
CREATE INDEX tasks_owner_open_idx ON public.tasks (owner_id, done_at, due_on);
CREATE INDEX tasks_case_id_idx ON public.tasks (case_id);
CREATE INDEX tasks_client_id_idx ON public.tasks (client_id);
CREATE INDEX tasks_eb3_case_id_idx ON public.tasks (eb3_case_id);

CREATE TABLE public.record_notes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  author_id uuid DEFAULT auth.uid() CONSTRAINT record_notes_author_id_fkey REFERENCES public.profiles(id) ON DELETE SET NULL,
  body text NOT NULL CONSTRAINT record_notes_body_length CHECK (char_length(btrim(body)) BETWEEN 1 AND 5000),
  case_id uuid REFERENCES public.cases(id) ON DELETE CASCADE,
  client_id uuid REFERENCES public.clients(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT record_notes_one_record CHECK (num_nonnulls(case_id, client_id) = 1)
);
CREATE INDEX record_notes_case_idx ON public.record_notes (case_id, created_at);
CREATE INDEX record_notes_client_idx ON public.record_notes (client_id, created_at);
CREATE INDEX record_notes_author_idx ON public.record_notes (author_id);

ALTER TABLE public.tasks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.record_notes ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.tasks, public.record_notes FROM anon, PUBLIC, authenticated;
GRANT SELECT, INSERT, DELETE ON TABLE public.tasks TO authenticated;
GRANT UPDATE (title, due_on, done_at) ON TABLE public.tasks TO authenticated;
GRANT SELECT, INSERT, DELETE ON TABLE public.record_notes TO authenticated;

CREATE POLICY "tasks own read" ON public.tasks
  FOR SELECT TO authenticated
  USING ((SELECT public.is_staff_or_admin()) AND owner_id = (SELECT auth.uid()));
CREATE POLICY "tasks own insert" ON public.tasks
  FOR INSERT TO authenticated
  WITH CHECK ((SELECT public.is_staff_or_admin()) AND owner_id = (SELECT auth.uid()));
CREATE POLICY "tasks own update" ON public.tasks
  FOR UPDATE TO authenticated
  USING ((SELECT public.is_staff_or_admin()) AND owner_id = (SELECT auth.uid()))
  WITH CHECK ((SELECT public.is_staff_or_admin()) AND owner_id = (SELECT auth.uid()));
CREATE POLICY "tasks own delete" ON public.tasks
  FOR DELETE TO authenticated
  USING ((SELECT public.is_staff_or_admin()) AND owner_id = (SELECT auth.uid()));

CREATE POLICY "record_notes staff read" ON public.record_notes
  FOR SELECT TO authenticated
  USING ((SELECT public.is_staff_or_admin()));
CREATE POLICY "record_notes staff insert" ON public.record_notes
  FOR INSERT TO authenticated
  WITH CHECK ((SELECT public.is_staff_or_admin()) AND author_id = (SELECT auth.uid()));
CREATE POLICY "record_notes admin delete" ON public.record_notes
  FOR DELETE TO authenticated
  USING ((SELECT public.is_staff_or_admin()) AND (SELECT public.is_admin()));

-- SECURITY DEFINER: staff may not insert into notifications directly (016).
-- Touches only the caller's own open tasks; returns how many reminders it made.
CREATE FUNCTION public.notify_due_tasks()
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  today date := (now() AT TIME ZONE 'America/Chicago')::date;
  created integer;
BEGIN
  IF NOT (SELECT public.is_staff_or_admin()) THEN
    RETURN 0;
  END IF;
  WITH due AS (
    UPDATE public.tasks t
    SET notified_on = today
    WHERE t.owner_id = (SELECT auth.uid())
      AND t.done_at IS NULL
      AND t.due_on IS NOT NULL
      AND t.due_on <= today
      AND (t.notified_on IS NULL OR t.notified_on < t.due_on)
    RETURNING t.id, t.title
  )
  INSERT INTO public.notifications (staff_id, type, message, entity_id)
  SELECT (SELECT auth.uid()), 'task_due', 'Task due: ' || due.title, due.id
  FROM due;
  GET DIAGNOSTICS created = ROW_COUNT;
  RETURN created;
END;
$$;
REVOKE ALL ON FUNCTION public.notify_due_tasks() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.notify_due_tasks() TO authenticated;

COMMIT;
