-- 022_eb3_grants.sql
--
-- Fix for 021. Supabase's default privileges give `authenticated` ALL on every
-- new public table, TRUNCATE / TRIGGER / REFERENCES included; TRUNCATE ignores
-- RLS. 021 revoked anon and PUBLIC only, so a signed-in account (an N400
-- end-user too) kept those extra rights, plus UPDATE on the timeline (RLS
-- still stopped it: no UPDATE policy, zero rows). Found by the 4-role matrix
-- on 2026-12-03, right after 021 was applied; nothing used the gap.
--
-- Same shape as 018: take everything back, grant only what the policies use.
-- Policies of 021 are unchanged.

BEGIN;

REVOKE ALL ON TABLE public.eb3_cases, public.eb3_events, public.eb3_dependents FROM authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.eb3_cases, public.eb3_dependents TO authenticated;
GRANT SELECT, INSERT, DELETE ON TABLE public.eb3_events TO authenticated;

COMMIT;
