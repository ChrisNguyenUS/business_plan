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
--   crm_chat_sync_state.lease_until         new column: a run holds a lease so runs never overlap
--   crm_chat_sync_acquire(int) / _release() take / free the lease; service_role only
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

ALTER TABLE public.crm_chat_sync_state ADD COLUMN IF NOT EXISTS lease_until timestamptz;

-- Takes the lease for p_seconds when it is free or expired; true when this caller got it.
CREATE OR REPLACE FUNCTION public.crm_chat_sync_acquire(p_seconds int)
RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_rows int;
BEGIN
  UPDATE public.crm_chat_sync_state
     SET lease_until = now() + make_interval(secs => p_seconds)
   WHERE id = 1 AND (lease_until IS NULL OR lease_until < now());
  GET DIAGNOSTICS v_rows = ROW_COUNT;
  RETURN v_rows = 1;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.crm_chat_sync_acquire(int) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.crm_chat_sync_acquire(int) TO service_role;

CREATE OR REPLACE FUNCTION public.crm_chat_sync_release()
RETURNS void
LANGUAGE sql SECURITY DEFINER SET search_path = public AS $$
  UPDATE public.crm_chat_sync_state SET lease_until = NULL WHERE id = 1;
$$;
REVOKE EXECUTE ON FUNCTION public.crm_chat_sync_release() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.crm_chat_sync_release() TO service_role;

COMMIT;
