-- 030_client_profile.sql
-- EB-3 portal slice E (My Profile): the client sees their own name, email and
-- phone, edits the phone, and picks the portal language. Staff keep editing
-- everything in the internal app under the existing clients policies.
BEGIN;

ALTER TABLE public.clients
  ADD COLUMN preferred_language text CHECK (preferred_language IN ('vi', 'en')),
  ADD COLUMN phone_updated_by_client_at timestamptz;

COMMENT ON COLUMN public.clients.preferred_language IS 'Portal language chosen by the client or staff; NULL = never chosen. Not profiles.preferred_language.';
COMMENT ON COLUMN public.clients.phone_updated_by_client_at IS 'Set only by portal_update_my_phone; staff edits leave it alone.';

-- Newest owned row only; never any other clients column.
CREATE FUNCTION public.portal_my_profile()
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  RETURN (
    SELECT jsonb_build_object(
             'first_name', c.first_name,
             'middle_name', c.middle_name,
             'last_name', c.last_name,
             'email', c.email,
             'phone', c.phone,
             'preferred_language', c.preferred_language)
      FROM public.clients c
     WHERE c.user_id = auth.uid()
     ORDER BY c.created_at DESC, c.id
     LIMIT 1
  );
END;
$$;
REVOKE ALL ON FUNCTION public.portal_my_profile() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.portal_my_profile() TO authenticated;

-- Every owned row describes the same person, so all of them get the new phone.
CREATE FUNCTION public.portal_update_my_phone(p_phone text)
RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_phone text := btrim(coalesce(p_phone, ''));
BEGIN
  PERFORM 1 FROM public.clients c WHERE c.user_id = auth.uid();
  IF NOT FOUND THEN
    RAISE EXCEPTION 'No client record.' USING ERRCODE = '42501';
  END IF;
  IF char_length(v_phone) > 30
     OR v_phone !~ '^[0-9+(). -]+$'
     OR char_length(regexp_replace(v_phone, '[^0-9]', '', 'g')) NOT BETWEEN 7 AND 15 THEN
    RAISE EXCEPTION 'Enter a valid phone number.' USING ERRCODE = '22023';
  END IF;
  UPDATE public.clients c
     SET phone = v_phone, phone_updated_by_client_at = now()
   WHERE c.user_id = auth.uid();
  RETURN v_phone;
END;
$$;
REVOKE ALL ON FUNCTION public.portal_update_my_phone(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.portal_update_my_phone(text) TO authenticated;

CREATE FUNCTION public.portal_set_my_language(p_lang text)
RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  PERFORM 1 FROM public.clients c WHERE c.user_id = auth.uid();
  IF NOT FOUND THEN
    RAISE EXCEPTION 'No client record.' USING ERRCODE = '42501';
  END IF;
  IF p_lang IS NULL OR p_lang NOT IN ('vi', 'en') THEN
    RAISE EXCEPTION 'Choose vi or en.' USING ERRCODE = '22023';
  END IF;
  UPDATE public.clients c
     SET preferred_language = p_lang
   WHERE c.user_id = auth.uid();
  RETURN p_lang;
END;
$$;
REVOKE ALL ON FUNCTION public.portal_set_my_language(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.portal_set_my_language(text) TO authenticated;

COMMIT;
