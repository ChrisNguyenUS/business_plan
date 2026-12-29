-- 059_crm_push_cron.sql
--
-- Manna CRM: look for notifications to send every minute (crm_push_tick, 058).
-- Run it only after 058 is live, crm-push-send is deployed and a test push reached a phone.
-- To test before this schedule exists: tap Gửi thử in the CRM on the phone, then run
-- SELECT public.crm_push_tick();  once in the SQL editor.
-- cron.schedule with an existing job name replaces that job, so this file can run again safely.
-- Emergency stop: SELECT cron.unschedule('crm-push');
-- The owner runs this in the SQL editor. Next migration: 060.

SELECT cron.schedule('crm-push', '* * * * *', 'SELECT public.crm_push_tick()');
