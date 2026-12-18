-- CRM: new prospect source "chris_fb" (Chris's own Facebook).
-- Only widens the CHECK list; no data changes, no grants touched.
ALTER TABLE public.crm_prospects DROP CONSTRAINT IF EXISTS crm_prospects_source_check;
ALTER TABLE public.crm_prospects
  ADD CONSTRAINT crm_prospects_source_check
  CHECK (source IS NULL OR source IN ('fb_ads', 'tiktok', 'referral', 'chatbotx', 'website', 'chris_fb', 'other'));
