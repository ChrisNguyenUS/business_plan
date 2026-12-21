-- CRM: service of a customer (EB-3, Tax, Bảo lãnh, Insurance).
-- Default 'eb3': every ChatbotX customer and every existing row is EB-3 until an admin changes it.
-- Only admin may set or change the service (trigger; staff/sales may only leave it at 'eb3' on insert).
-- crm_ingest_chat (service_role, auth.uid() null) keeps the default.

ALTER TABLE public.crm_prospects
  ADD COLUMN service text NOT NULL DEFAULT 'eb3';

ALTER TABLE public.crm_prospects
  ADD CONSTRAINT crm_prospects_service_known CHECK (service IN ('eb3', 'tax', 'bao_lanh', 'insurance'));

-- Column grants, same pattern as 038: authenticated may write the column (the trigger decides who may).
GRANT INSERT (service), UPDATE (service) ON TABLE public.crm_prospects TO authenticated;

CREATE FUNCTION public.crm_guard_service()
RETURNS trigger
LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF NOT public.is_admin() THEN
    IF TG_OP = 'INSERT' AND NEW.service <> 'eb3' THEN
      RAISE EXCEPTION 'only admin may set the service' USING ERRCODE = '42501';
    END IF;
    IF TG_OP = 'UPDATE' AND NEW.service IS DISTINCT FROM OLD.service THEN
      RAISE EXCEPTION 'only admin may change the service' USING ERRCODE = '42501';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.crm_guard_service() FROM PUBLIC, anon, authenticated;

CREATE TRIGGER crm_prospects_guard_service
  BEFORE INSERT OR UPDATE OF service ON public.crm_prospects
  FOR EACH ROW EXECUTE FUNCTION public.crm_guard_service();
