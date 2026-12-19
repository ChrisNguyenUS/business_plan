-- 048_crm_chatbotx_cron_auth.sql
--
-- Manna CRM x ChatbotX, step B: shared secret that lets pg_cron (through pg_net) call the
-- Edge Function crm-chatbotx-sync. Design: docs/crm/chatbotx-sync-design.md §3. Builds on 046 + 047.
--
-- Changes:
--   vault secret crm_chatbotx_sync_secret   random 32-byte hex, created only if absent; nobody
--                                           ever reads it (the cron job and the function check it
--                                           inside the database)
--   crm_chat_sync_authorized(text)          true when the argument equals that secret; service_role only
--
-- The owner runs this in the SQL editor. No cron schedule here: next migration 049 adds it.

BEGIN;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM vault.secrets WHERE name = 'crm_chatbotx_sync_secret') THEN
    PERFORM vault.create_secret(
      encode(extensions.gen_random_bytes(32), 'hex'),
      'crm_chatbotx_sync_secret',
      'Shared secret between pg_cron and the crm-chatbotx-sync Edge Function'
    );
  END IF;
END
$$;

CREATE OR REPLACE FUNCTION public.crm_chat_sync_authorized(p_secret text)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT coalesce(p_secret, '') <> ''
     AND EXISTS (SELECT 1
                   FROM vault.decrypted_secrets
                  WHERE name = 'crm_chatbotx_sync_secret'
                    AND decrypted_secret = p_secret);
$$;
REVOKE EXECUTE ON FUNCTION public.crm_chat_sync_authorized(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.crm_chat_sync_authorized(text) TO service_role;

COMMIT;
