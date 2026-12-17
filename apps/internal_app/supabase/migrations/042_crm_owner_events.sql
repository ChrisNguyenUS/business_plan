-- 042_crm_owner_events.sql
--
-- Manna CRM: history of who a prospect was assigned to.
--
--   crm_owner_events   SELECT for CRM users, DELETE for admins; rows come only
--                      from the trigger below (no INSERT grant for anyone)
--
-- Same shape as crm_stage_events (038). Logged on UPDATE only: the creation of
-- a prospect is already its own timeline entry. No backfill: earlier changes
-- were never recorded and are not guessed.

BEGIN;

CREATE TABLE public.crm_owner_events (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  prospect_id  uuid NOT NULL REFERENCES public.crm_prospects(id) ON DELETE CASCADE,
  from_owner   uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  to_owner     uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  author_id    uuid DEFAULT auth.uid() REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at   timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX crm_owner_events_prospect_idx   ON public.crm_owner_events (prospect_id, created_at DESC);
CREATE INDEX crm_owner_events_from_owner_idx ON public.crm_owner_events (from_owner);
CREATE INDEX crm_owner_events_to_owner_idx   ON public.crm_owner_events (to_owner);
CREATE INDEX crm_owner_events_author_id_idx  ON public.crm_owner_events (author_id);

-- Definer: crm_owner_events has no INSERT grant for anyone.
CREATE FUNCTION public.crm_log_owner_change()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NEW.owner_id IS DISTINCT FROM OLD.owner_id THEN
    INSERT INTO public.crm_owner_events (prospect_id, from_owner, to_owner)
    VALUES (NEW.id, OLD.owner_id, NEW.owner_id);
  END IF;
  RETURN NULL;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.crm_log_owner_change() FROM PUBLIC, anon, authenticated;

CREATE TRIGGER crm_prospects_log_owner
  AFTER UPDATE OF owner_id ON public.crm_prospects
  FOR EACH ROW EXECUTE FUNCTION public.crm_log_owner_change();

ALTER TABLE public.crm_owner_events ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.crm_owner_events FROM PUBLIC, anon, authenticated;
GRANT ALL ON TABLE public.crm_owner_events TO service_role;
GRANT SELECT, DELETE ON TABLE public.crm_owner_events TO authenticated;

CREATE POLICY "crm_owner_events crm read" ON public.crm_owner_events
  FOR SELECT TO authenticated USING ((SELECT public.is_crm_user()));
CREATE POLICY "crm_owner_events admin delete" ON public.crm_owner_events
  FOR DELETE TO authenticated USING ((SELECT public.is_admin()));

COMMIT;
