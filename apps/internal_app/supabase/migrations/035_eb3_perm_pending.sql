-- 035_eb3_perm_pending.sql
--
-- New EB-3 stage perm_pending ("Pending PERM filing"), between employer_match
-- and perm_filed. Widens the three stage lists; no row changes.
-- Move a case to it only once the website that knows it is deployed.

BEGIN;

ALTER TABLE public.eb3_cases DROP CONSTRAINT eb3_cases_stage_known;
ALTER TABLE public.eb3_cases
  ADD CONSTRAINT eb3_cases_stage_known CHECK (stage IN ('screening', 'contract', 'employer_match', 'perm_pending', 'perm_filed', 'perm_approved', 'i140_filed', 'i140_approved', 'waiting_pd', 'nvc', 'ds260_submitted', 'dq', 'interview_scheduled', 'consular_interview', 'visa_issued', 'entered_us', 'i485_filed', 'biometrics_interview', 'green_card', 'on_hold', 'cancelled'));

ALTER TABLE public.eb3_events DROP CONSTRAINT eb3_events_milestone_stage_known;
ALTER TABLE public.eb3_events
  ADD CONSTRAINT eb3_events_milestone_stage_known CHECK (milestone_stage IS NULL OR milestone_stage IN ('screening', 'contract', 'employer_match', 'perm_pending', 'perm_filed', 'perm_approved', 'i140_filed', 'i140_approved', 'nvc', 'ds260_submitted', 'dq', 'interview_scheduled', 'consular_interview', 'visa_issued', 'entered_us', 'i485_filed', 'biometrics_interview', 'green_card'));

ALTER TABLE public.eb3_milestones DROP CONSTRAINT eb3_milestones_stage_check;
ALTER TABLE public.eb3_milestones
  ADD CONSTRAINT eb3_milestones_stage_check CHECK (stage IN ('screening', 'contract', 'employer_match', 'perm_pending', 'perm_filed', 'perm_approved', 'i140_filed', 'i140_approved', 'nvc', 'ds260_submitted', 'dq', 'interview_scheduled', 'consular_interview', 'visa_issued', 'entered_us', 'i485_filed', 'biometrics_interview', 'green_card'));

COMMIT;
