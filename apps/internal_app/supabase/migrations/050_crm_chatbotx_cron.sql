-- 050_crm_chatbotx_cron.sql
--
-- Manna CRM x ChatbotX, step B: run the Edge Function crm-chatbotx-sync every 5 minutes.
-- Design: docs/crm/chatbotx-sync-design.md §3. Needs 048 (vault secret + lease) and pg_cron + pg_net.
-- The secret is read from the vault each run, so it never appears in cron.job.command.
-- cron.schedule with an existing job name replaces that job, so this file can run again safely.
-- The owner runs this in the SQL editor. Next migration: 051.

SELECT cron.schedule(
  'crm-chatbotx-sync',
  '*/5 * * * *',
  $cron$
  SELECT net.http_post(
    url := 'https://ffsrlmtqzlidnuitkdvw.supabase.co/functions/v1/crm-chatbotx-sync',
    headers := jsonb_build_object(
      'content-type', 'application/json',
      'x-sync-secret', (SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name = 'crm_chatbotx_sync_secret')
    ),
    body := '{}'::jsonb,
    timeout_milliseconds := 150000
  );
  $cron$
);
