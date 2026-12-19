-- CRM: new lost reason "other_service" (lead did not ask about EB-3 / asked about another service).
-- Only widens the CHECK list; no data changes, no grants touched.
ALTER TABLE public.crm_prospects DROP CONSTRAINT IF EXISTS crm_prospects_lost_reason_check;
ALTER TABLE public.crm_prospects
  ADD CONSTRAINT crm_prospects_lost_reason_check
  CHECK (lost_reason IS NULL OR lost_reason IN ('not_eligible', 'declined', 'no_response', 'price', 'other_service', 'other'));
