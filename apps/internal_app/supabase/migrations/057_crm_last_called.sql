-- 057_crm_last_called.sql
--
-- Manna CRM: "Lần liên hệ cuối" = the last time staff CALLED the customer, answered or not.
-- Owner decision 2026-12-23. Builds on 047. Next migration is 058.
--
-- Rule: crm_prospects.last_called_at =
--         newest crm_interactions.occurred_at with channel = 'call', any outcome
-- Chat messages, Messenger / Zalo / in-person records never count.
-- last_contacted_at ("a person really talked to the customer") and last_attempt_at are unchanged.
--
-- Changes:
--   crm_prospects.last_called_at    new system column, no write grant (like last_contacted_at)
--   crm_touch_last_contacted()      CREATE OR REPLACE: the 047 definition + last_called_at
--   crm_interactions_touch_prospect trigger also fires when a record's channel is edited
--
-- Run this BEFORE deploying the CRM app that reads last_called_at.

BEGIN;

ALTER TABLE public.crm_prospects ADD COLUMN last_called_at timestamptz;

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
     SET last_contacted_at = GREATEST(s.reached_at, p.last_human_reply_at),
         last_attempt_at   = s.attempt_at,
         last_called_at    = s.called_at
    FROM (SELECT max(occurred_at) FILTER (WHERE outcome IN ('reached', 'refused')) AS reached_at,
                 max(occurred_at) AS attempt_at,
                 max(occurred_at) FILTER (WHERE channel = 'call') AS called_at
            FROM public.crm_interactions
           WHERE prospect_id = v_prospect) s
   WHERE p.id = v_prospect;
  RETURN NULL;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.crm_touch_last_contacted() FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE TRIGGER crm_interactions_touch_prospect
  AFTER INSERT OR UPDATE OF occurred_at, outcome, channel OR DELETE ON public.crm_interactions
  FOR EACH ROW EXECUTE FUNCTION public.crm_touch_last_contacted();

-- Calls already recorded.
UPDATE public.crm_prospects p
   SET last_called_at = s.called_at
  FROM (SELECT prospect_id, max(occurred_at) AS called_at
          FROM public.crm_interactions
         WHERE channel = 'call'
         GROUP BY prospect_id) s
 WHERE p.id = s.prospect_id;

COMMIT;
