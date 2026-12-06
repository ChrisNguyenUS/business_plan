-- 025_client_portal.sql — business progress tracker slice 3: client portal.
-- Spec: docs/superpowers/specs/2026-12-05-client-portal-slice3-design.md
-- The owner runs this in the Supabase SQL editor (never via the MCP tool).
--
-- client_portal_invites: one row per invite email sent (audit + claim tokens).
--   Nobody but the service role and the functions below can touch it.
-- portal_auth_user_for_email: service role only; the internal app's invite.
-- claim_portal_invite / portal_link_by_google / portal_my_services: signed-in
--   users only; each checks auth.uid() itself.

BEGIN;

CREATE TABLE public.client_portal_invites (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  client_id   uuid NOT NULL REFERENCES public.clients(id) ON DELETE CASCADE,
  kind        text NOT NULL CHECK (kind IN ('claim', 'set_password')),
  email       text NOT NULL CHECK (char_length(email) BETWEEN 3 AND 320),
  token_hash  text UNIQUE CHECK (token_hash IS NULL OR token_hash ~ '^[0-9a-f]{64}$'),
  expires_at  timestamptz NOT NULL,
  used_at     timestamptz,
  used_by     uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_by  uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at  timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT client_portal_invites_claim_has_token CHECK ((kind = 'claim') = (token_hash IS NOT NULL))
);

CREATE INDEX client_portal_invites_client_idx     ON public.client_portal_invites (client_id, created_at DESC);
CREATE INDEX client_portal_invites_used_by_idx    ON public.client_portal_invites (used_by);
CREATE INDEX client_portal_invites_created_by_idx ON public.client_portal_invites (created_by);
CREATE INDEX clients_lower_email_idx              ON public.clients (lower(email));

-- An admin's Disconnect: Google auto-link must not undo it. Any invite clears it.
ALTER TABLE public.clients ADD COLUMN portal_disconnected_at timestamptz;

-- Linking a client used to switch on the 009 self-read branches, which hand a
-- client their raw clients / cases rows (SSN, staff notes, package). The portal
-- reads only through portal_my_services(), so these reads become staff-only.
DROP POLICY "clients read" ON public.clients;
CREATE POLICY "clients read" ON public.clients
  FOR SELECT TO authenticated
  USING ((select public.is_staff_or_admin()));
DROP POLICY "cases read" ON public.cases;
CREATE POLICY "cases read" ON public.cases
  FOR SELECT TO authenticated
  USING ((select public.is_staff_or_admin()));

ALTER TABLE public.client_portal_invites ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.client_portal_invites FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.client_portal_invites TO service_role;

-- Internal app invite: is there an account for this email, is it staff,
-- has anyone ever signed in to it, does it have a password someone chose?
CREATE FUNCTION public.portal_auth_user_for_email(p_email text)
RETURNS TABLE (user_id uuid, is_staff boolean, signed_in boolean, has_password boolean, email text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT u.id,
         coalesce(p.role IN ('admin', 'staff'), false),
         u.last_sign_in_at IS NOT NULL,
         coalesce(u.encrypted_password, '') <> '',
         u.email::text
  FROM auth.users u
  LEFT JOIN public.profiles p ON p.id = u.id
  WHERE lower(u.email) = lower(btrim(p_email))
  LIMIT 1;
$$;
REVOKE ALL ON FUNCTION public.portal_auth_user_for_email(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.portal_auth_user_for_email(text) TO service_role;

-- Same facts for the account a client is already linked to (its email may differ
-- from the client's current one after staff fixed a typo).
CREATE FUNCTION public.portal_auth_user_by_id(p_user_id uuid)
RETURNS TABLE (user_id uuid, is_staff boolean, signed_in boolean, has_password boolean, email text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT u.id,
         coalesce(p.role IN ('admin', 'staff'), false),
         u.last_sign_in_at IS NOT NULL,
         coalesce(u.encrypted_password, '') <> '',
         u.email::text
  FROM auth.users u
  LEFT JOIN public.profiles p ON p.id = u.id
  WHERE u.id = p_user_id;
$$;
REVOKE ALL ON FUNCTION public.portal_auth_user_by_id(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.portal_auth_user_by_id(uuid) TO service_role;

-- Website claim page: link the signed-in user to the invited client.
CREATE FUNCTION public.claim_portal_invite(p_token text)
RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_uid          uuid := auth.uid();
  v_user_email   text;
  v_inv          public.client_portal_invites%ROWTYPE;
  v_owner        uuid;
  v_client_email text;
BEGIN
  IF v_uid IS NULL OR p_token IS NULL OR p_token !~ '^[A-Za-z0-9_-]{43}$' THEN
    RETURN 'invalid';
  END IF;

  SELECT * INTO v_inv FROM public.client_portal_invites
   WHERE kind = 'claim'
     AND token_hash = encode(pg_catalog.sha256(convert_to(p_token, 'UTF8')), 'hex')
   FOR UPDATE;
  IF NOT FOUND THEN RETURN 'invalid'; END IF;
  IF v_inv.used_at IS NOT NULL OR v_inv.expires_at <= now() THEN RETURN 'expired'; END IF;

  SELECT email INTO v_user_email FROM auth.users WHERE id = v_uid;
  IF lower(coalesce(v_user_email, '')) <> lower(v_inv.email) THEN RETURN 'email_mismatch'; END IF;

  SELECT user_id, email INTO v_owner, v_client_email FROM public.clients WHERE id = v_inv.client_id FOR UPDATE;
  -- Staff changed the client's email after this invite: the old link is dead.
  IF lower(btrim(coalesce(v_client_email, ''))) <> lower(v_inv.email) THEN RETURN 'expired'; END IF;
  IF v_owner IS NOT NULL AND v_owner <> v_uid THEN RETURN 'already_linked'; END IF;

  UPDATE public.clients SET user_id = v_uid, portal_disconnected_at = NULL WHERE id = v_inv.client_id;
  UPDATE public.client_portal_invites SET used_at = now(), used_by = v_uid WHERE id = v_inv.id;
  RETURN 'ok';
END;
$$;
REVOKE ALL ON FUNCTION public.claim_portal_invite(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.claim_portal_invite(text) TO authenticated;

-- Website portal load: link a Google sign-in to the one client with its email.
CREATE FUNCTION public.portal_link_by_google()
RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_uid   uuid := auth.uid();
  v_email text;
  v_ids   uuid[];
BEGIN
  IF v_uid IS NULL THEN RETURN 'skipped'; END IF;
  IF EXISTS (SELECT 1 FROM public.profiles WHERE id = v_uid AND role IN ('admin', 'staff')) THEN
    RETURN 'skipped';
  END IF;

  SELECT u.email INTO v_email
    FROM auth.users u
   WHERE u.id = v_uid
     -- Google-only: an account that also has a password (or another sign-in)
     -- may have been registered by someone else before Google got linked to it.
     AND coalesce(u.encrypted_password, '') = ''
     AND EXISTS (
       SELECT 1 FROM auth.identities i
        WHERE i.user_id = u.id
          AND i.provider = 'google'
          AND lower(i.identity_data ->> 'email') = lower(u.email)
     )
     AND NOT EXISTS (
       SELECT 1 FROM auth.identities o
        WHERE o.user_id = u.id AND o.provider <> 'google'
     );
  IF v_email IS NULL THEN RETURN 'skipped'; END IF;

  SELECT array_agg(id) INTO v_ids
    FROM public.clients
   WHERE lower(btrim(email)) = lower(v_email) AND user_id IS NULL AND portal_disconnected_at IS NULL;
  IF v_ids IS NULL THEN RETURN 'none'; END IF;
  IF array_length(v_ids, 1) > 1 THEN RETURN 'ambiguous'; END IF;

  UPDATE public.clients SET user_id = v_uid WHERE id = v_ids[1] AND user_id IS NULL;
  RETURN 'linked';
END;
$$;
REVOKE ALL ON FUNCTION public.portal_link_by_google() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.portal_link_by_google() TO authenticated;

-- Website portal: everything the signed-in client may see, safe fields only.
CREATE FUNCTION public.portal_my_services()
RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  WITH mine AS (
    SELECT c.id, c.first_name FROM public.clients c WHERE c.user_id = auth.uid()
  )
  SELECT jsonb_build_object(
    'clients', coalesce((
      SELECT jsonb_agg(jsonb_build_object('id', m.id, 'first_name', m.first_name) ORDER BY m.first_name)
        FROM mine m), '[]'::jsonb),
    'jobs', coalesce((
      SELECT jsonb_agg(jsonb_build_object(
               'id', j.id,
               'service_type', j.service_type,
               'template_key', j.template_key,
               'title_en', t.title_en,
               'title_vi', t.title_vi,
               'status', j.status,
               'updated_at', j.updated_at,
               'steps', coalesce((
                 SELECT jsonb_agg(jsonb_build_object(
                          'id', s.id, 'position', s.position,
                          'title_en', s.title_en, 'title_vi', s.title_vi,
                          'owner', s.owner, 'status', s.status, 'client_note', s.client_note)
                        ORDER BY s.position)
                   FROM public.job_steps s
                  WHERE s.job_id = j.id AND s.client_visible), '[]'::jsonb))
             ORDER BY j.updated_at DESC)
        FROM public.jobs j
        LEFT JOIN public.job_templates t ON t.key = j.template_key
       WHERE j.client_id IN (SELECT id FROM mine)), '[]'::jsonb),
    'eb3', coalesce((
      SELECT jsonb_agg(jsonb_build_object(
               'id', x.id,
               'stage', x.stage,
               'path', x.path,
               'priority_date', x.priority_date,
               'employer_name', x.employer_name,
               'job_title', x.job_title,
               'events', coalesce((
                 SELECT jsonb_agg(jsonb_build_object(
                          'kind', e.kind, 'to_stage', e.to_stage, 'body', e.body, 'created_at', e.created_at)
                        ORDER BY e.created_at DESC)
                   FROM public.eb3_events e
                  WHERE e.eb3_case_id = x.id AND e.client_visible), '[]'::jsonb))
             ORDER BY x.created_at DESC)
        FROM public.eb3_cases x
       WHERE x.client_id IN (SELECT id FROM mine)), '[]'::jsonb),
    'cases', coalesce((
      SELECT jsonb_agg(jsonb_build_object(
               'id', k.id,
               'case_type', k.case_type,
               'status', k.status,
               'forms', coalesce((
                 SELECT jsonb_agg(jsonb_build_object(
                          'form_type', f.form_type, 'receipt_number', f.receipt_number,
                          'current_uscis_status', f.current_uscis_status, 'last_checked_at', f.last_checked_at)
                        ORDER BY f.form_type)
                   FROM public.case_forms f
                  WHERE f.case_id = k.id), '[]'::jsonb))
             ORDER BY k.created_at DESC)
        FROM public.cases k
       WHERE k.primary_client_id IN (SELECT id FROM mine)
          OR k.secondary_client_id IN (SELECT id FROM mine)), '[]'::jsonb)
  );
$$;
REVOKE ALL ON FUNCTION public.portal_my_services() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.portal_my_services() TO authenticated;

COMMIT;
