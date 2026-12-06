-- 028_eb3_family.sql
--
-- EB-3 client portal, slice C: Family.
-- Spec: docs/superpowers/specs/2026-12-06-eb3-portal-slice-c-family-design.md
--
--   1. clients: citizenship + passport for the principal applicant
--   2. eb3_dependents: name parts, identity, passport, applicant status, notes
--   3. eb3_family_change_requests (client correction requests)
--   4. eb3_events: staff-only kind family_update
--   5. client RPCs: portal_my_family, portal_request_family_change
--
-- Clients reach the data through the RPCs alone. No RPC returns internal_note
-- or a full passport number (last 4 characters only).

BEGIN;

-- ── 1. principal applicant ───────────────────────────────────────────────
ALTER TABLE public.clients
  ADD COLUMN citizenship_country text CHECK (citizenship_country IS NULL OR char_length(btrim(citizenship_country)) BETWEEN 1 AND 80),
  ADD COLUMN passport_number     text CHECK (passport_number IS NULL OR passport_number ~ '^[A-Z0-9]{5,20}$'),
  ADD COLUMN passport_expires_on date;

-- ── 2. dependents ────────────────────────────────────────────────────────
ALTER TABLE public.eb3_dependents
  ADD COLUMN first_name          text,
  ADD COLUMN middle_name         text CHECK (middle_name IS NULL OR char_length(btrim(middle_name)) BETWEEN 1 AND 60),
  ADD COLUMN last_name           text,
  ADD COLUMN country_of_birth    text CHECK (country_of_birth IS NULL OR char_length(btrim(country_of_birth)) BETWEEN 1 AND 80),
  ADD COLUMN citizenship_country text CHECK (citizenship_country IS NULL OR char_length(btrim(citizenship_country)) BETWEEN 1 AND 80),
  ADD COLUMN passport_number     text CHECK (passport_number IS NULL OR passport_number ~ '^[A-Z0-9]{5,20}$'),
  ADD COLUMN passport_expires_on date,
  ADD COLUMN applicant_status    text NOT NULL DEFAULT 'included' CHECK (applicant_status IN ('included', 'follow_to_join', 'other')),
  ADD COLUMN client_note         text CHECK (client_note IS NULL OR char_length(client_note) <= 1000),
  ADD COLUMN internal_note       text CHECK (internal_note IS NULL OR char_length(internal_note) <= 2000),
  ADD COLUMN client_updated_at   timestamptz NOT NULL DEFAULT now();

-- Backfill: everything before the last space is the first name, the last word
-- is the last name (one word: both get it). Staff can fix names afterwards.
UPDATE public.eb3_dependents
   SET first_name = left(CASE WHEN btrim(full_name) ~ '\s' THEN btrim(regexp_replace(btrim(full_name), '\s+\S+$', '')) ELSE btrim(full_name) END, 60),
       last_name  = left(CASE WHEN btrim(full_name) ~ '\s' THEN substring(btrim(full_name) FROM '(\S+)$') ELSE btrim(full_name) END, 60);

ALTER TABLE public.eb3_dependents
  ALTER COLUMN first_name SET NOT NULL,
  ALTER COLUMN last_name SET NOT NULL,
  ADD CONSTRAINT eb3_dependents_first_name_len CHECK (char_length(btrim(first_name)) BETWEEN 1 AND 60),
  ADD CONSTRAINT eb3_dependents_last_name_len CHECK (char_length(btrim(last_name)) BETWEEN 1 AND 60);

-- full_name is derived (search, slice B and the case page still read it).
-- client_updated_at moves only when something the client sees changes.
CREATE FUNCTION public.eb3_dependents_touch()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  NEW.first_name := btrim(NEW.first_name);
  NEW.middle_name := nullif(btrim(NEW.middle_name), '');
  NEW.last_name := btrim(NEW.last_name);
  NEW.full_name := concat_ws(' ', NEW.first_name, NEW.middle_name, NEW.last_name);
  IF TG_OP = 'INSERT' THEN
    NEW.client_updated_at := now();
  ELSIF NEW.first_name IS DISTINCT FROM OLD.first_name
     OR NEW.middle_name IS DISTINCT FROM OLD.middle_name
     OR NEW.last_name IS DISTINCT FROM OLD.last_name
     OR NEW.relation IS DISTINCT FROM OLD.relation
     OR NEW.date_of_birth IS DISTINCT FROM OLD.date_of_birth
     OR NEW.country_of_birth IS DISTINCT FROM OLD.country_of_birth
     OR NEW.citizenship_country IS DISTINCT FROM OLD.citizenship_country
     OR NEW.passport_number IS DISTINCT FROM OLD.passport_number
     OR NEW.passport_expires_on IS DISTINCT FROM OLD.passport_expires_on
     OR NEW.applicant_status IS DISTINCT FROM OLD.applicant_status
     OR NEW.client_note IS DISTINCT FROM OLD.client_note THEN
    NEW.client_updated_at := now();
  ELSE
    NEW.client_updated_at := OLD.client_updated_at;
  END IF;
  RETURN NEW;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.eb3_dependents_touch() FROM PUBLIC, anon, authenticated;

CREATE TRIGGER eb3_dependents_touch
  BEFORE INSERT OR UPDATE ON public.eb3_dependents
  FOR EACH ROW EXECUTE FUNCTION public.eb3_dependents_touch();

-- ── 3. correction requests ───────────────────────────────────────────────
CREATE TABLE public.eb3_family_change_requests (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  eb3_case_id   uuid NOT NULL REFERENCES public.eb3_cases(id) ON DELETE CASCADE,
  dependent_id  uuid REFERENCES public.eb3_dependents(id) ON DELETE SET NULL,
  -- NULL dependent_id alone is ambiguous (principal vs removed dependent), so principal requests are flagged.
  for_principal boolean NOT NULL DEFAULT false,
  person_label  text NOT NULL CHECK (char_length(btrim(person_label)) BETWEEN 1 AND 200),
  message       text NOT NULL CHECK (char_length(btrim(message)) BETWEEN 1 AND 1000),
  status        text NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'resolved')),
  staff_reply   text CHECK (staff_reply IS NULL OR char_length(staff_reply) <= 1000),
  created_by    uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at    timestamptz NOT NULL DEFAULT now(),
  resolved_at   timestamptz,
  resolved_by   uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  CONSTRAINT eb3_family_change_requests_principal_chk CHECK (NOT for_principal OR dependent_id IS NULL)
);

CREATE INDEX eb3_family_change_requests_case_idx ON public.eb3_family_change_requests (eb3_case_id, created_at DESC);
CREATE INDEX eb3_family_change_requests_dependent_idx ON public.eb3_family_change_requests (dependent_id);
CREATE INDEX eb3_family_change_requests_created_by_idx ON public.eb3_family_change_requests (created_by);
CREATE INDEX eb3_family_change_requests_resolved_by_idx ON public.eb3_family_change_requests (resolved_by);

CREATE FUNCTION public.eb3_family_change_requests_touch()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  IF NEW.dependent_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM public.eb3_dependents d WHERE d.id = NEW.dependent_id AND d.eb3_case_id = NEW.eb3_case_id
  ) AND (TG_OP = 'INSERT' OR NEW.dependent_id IS DISTINCT FROM OLD.dependent_id) THEN
    RAISE EXCEPTION 'That person is not on this case.' USING ERRCODE = '23514';
  END IF;
  IF TG_OP = 'INSERT' THEN
    NEW.created_by := coalesce(NEW.created_by, auth.uid());
  END IF;
  IF NEW.status = 'resolved' AND (TG_OP = 'INSERT' OR OLD.status <> 'resolved') THEN
    NEW.resolved_at := now();
    NEW.resolved_by := auth.uid();
  ELSIF NEW.status = 'open' THEN
    NEW.resolved_at := NULL;
    NEW.resolved_by := NULL;
  END IF;
  RETURN NEW;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.eb3_family_change_requests_touch() FROM PUBLIC, anon, authenticated;

CREATE TRIGGER eb3_family_change_requests_touch
  BEFORE INSERT OR UPDATE ON public.eb3_family_change_requests
  FOR EACH ROW EXECUTE FUNCTION public.eb3_family_change_requests_touch();

ALTER TABLE public.eb3_family_change_requests ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.eb3_family_change_requests FROM anon, PUBLIC, authenticated;
GRANT SELECT, UPDATE, DELETE ON TABLE public.eb3_family_change_requests TO authenticated;

CREATE POLICY "eb3_family_change_requests staff read" ON public.eb3_family_change_requests
  FOR SELECT TO authenticated USING ((SELECT public.is_staff_or_admin()));
CREATE POLICY "eb3_family_change_requests staff update" ON public.eb3_family_change_requests
  FOR UPDATE TO authenticated
  USING ((SELECT public.is_staff_or_admin())) WITH CHECK ((SELECT public.is_staff_or_admin()));
CREATE POLICY "eb3_family_change_requests admin delete" ON public.eb3_family_change_requests
  FOR DELETE TO authenticated USING ((SELECT public.is_admin()));

-- ── 4. events ────────────────────────────────────────────────────────────
ALTER TABLE public.eb3_events DROP CONSTRAINT eb3_events_kind_check;
ALTER TABLE public.eb3_events DROP CONSTRAINT eb3_events_shape;
ALTER TABLE public.eb3_events
  ADD CONSTRAINT eb3_events_kind_check CHECK (kind IN ('stage_change', 'note', 'milestone_update', 'document_update', 'family_update')),
  ADD CONSTRAINT eb3_events_shape CHECK (
    (kind = 'stage_change' AND to_stage IS NOT NULL AND body IS NULL AND milestone_stage IS NULL AND document_request_id IS NULL)
    OR (kind = 'note' AND from_stage IS NULL AND to_stage IS NULL AND milestone_stage IS NULL AND document_request_id IS NULL AND char_length(btrim(body)) > 0)
    OR (kind = 'milestone_update' AND from_stage IS NULL AND to_stage IS NULL AND milestone_stage IS NOT NULL AND document_request_id IS NULL AND char_length(btrim(body)) > 0 AND NOT client_visible)
    OR (kind = 'document_update' AND from_stage IS NULL AND to_stage IS NULL AND milestone_stage IS NULL AND char_length(btrim(body)) > 0 AND NOT client_visible)
    OR (kind = 'family_update' AND from_stage IS NULL AND to_stage IS NULL AND milestone_stage IS NULL AND document_request_id IS NULL AND char_length(btrim(body)) > 0 AND NOT client_visible)
  );

-- ── 5. client RPCs ───────────────────────────────────────────────────────
CREATE FUNCTION public.portal_my_family()
RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT coalesce(jsonb_agg(jsonb_build_object(
           'eb3_case_id', x.id,
           'stage', x.stage,
           'people',
             jsonb_build_array(jsonb_build_object(
               'id', NULL,
               'relation', 'principal',
               'first_name', c.first_name,
               'middle_name', c.middle_name,
               'last_name', c.last_name,
               'date_of_birth', c.date_of_birth,
               'country_of_birth', c.country_of_birth,
               'citizenship_country', c.citizenship_country,
               'passport_last4', right(c.passport_number, 4),
               'passport_expires_on', c.passport_expires_on,
               'applicant_status', 'principal',
               'client_note', NULL,
               'client_updated_at', NULL))
             || coalesce((
               SELECT jsonb_agg(jsonb_build_object(
                        'id', d.id,
                        'relation', d.relation,
                        'first_name', d.first_name,
                        'middle_name', d.middle_name,
                        'last_name', d.last_name,
                        'date_of_birth', d.date_of_birth,
                        'country_of_birth', d.country_of_birth,
                        'citizenship_country', d.citizenship_country,
                        'passport_last4', right(d.passport_number, 4),
                        'passport_expires_on', d.passport_expires_on,
                        'applicant_status', d.applicant_status,
                        'client_note', d.client_note,
                        'client_updated_at', d.client_updated_at)
                      ORDER BY CASE d.relation WHEN 'spouse' THEN 0 ELSE 1 END, d.date_of_birth ASC NULLS LAST, d.full_name)
                 FROM public.eb3_dependents d
                WHERE d.eb3_case_id = x.id), '[]'::jsonb),
           'requests', coalesce((
             SELECT jsonb_agg(jsonb_build_object(
                      'id', q.id,
                      'dependent_id', q.dependent_id,
                      'for_principal', q.for_principal,
                      'person_label', q.person_label,
                      'message', q.message,
                      'status', q.status,
                      'staff_reply', q.staff_reply,
                      'created_at', q.created_at,
                      'resolved_at', q.resolved_at)
                    ORDER BY q.created_at DESC)
               FROM (SELECT r.id, r.dependent_id, r.for_principal, r.person_label, r.message, r.status, r.staff_reply, r.created_at, r.resolved_at
                       FROM public.eb3_family_change_requests r
                      WHERE r.eb3_case_id = x.id
                      ORDER BY r.created_at DESC
                      LIMIT 50) q), '[]'::jsonb))
         ORDER BY x.created_at DESC), '[]'::jsonb)
    FROM public.eb3_cases x
    JOIN public.clients c ON c.id = x.client_id
   WHERE c.user_id = auth.uid();
$$;
REVOKE ALL ON FUNCTION public.portal_my_family() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.portal_my_family() TO authenticated;

CREATE FUNCTION public.portal_request_family_change(p_eb3_case_id uuid, p_dependent_id uuid, p_message text)
RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_message text := btrim(coalesce(p_message, ''));
  v_label   text;
  v_id      uuid;
BEGIN
  SELECT concat_ws(' ', c.first_name, nullif(btrim(c.middle_name), ''), c.last_name) INTO v_label
    FROM public.eb3_cases x JOIN public.clients c ON c.id = x.client_id
   WHERE x.id = p_eb3_case_id AND c.user_id = auth.uid() AND x.stage <> 'cancelled';
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Unknown case.' USING ERRCODE = '42501';
  END IF;
  IF p_dependent_id IS NOT NULL THEN
    SELECT d.full_name INTO v_label
      FROM public.eb3_dependents d
     WHERE d.id = p_dependent_id AND d.eb3_case_id = p_eb3_case_id;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'Unknown person.' USING ERRCODE = '22023';
    END IF;
  END IF;
  IF char_length(v_message) NOT BETWEEN 1 AND 1000 THEN
    RAISE EXCEPTION 'Write what should be corrected (1 to 1000 characters).' USING ERRCODE = '22023';
  END IF;
  IF (SELECT count(*) FROM public.eb3_family_change_requests r
       WHERE r.eb3_case_id = p_eb3_case_id AND r.status = 'open') >= 20 THEN
    RAISE EXCEPTION 'Too many open requests on this case.' USING ERRCODE = '22023';
  END IF;

  INSERT INTO public.eb3_family_change_requests (eb3_case_id, dependent_id, for_principal, person_label, message, created_by)
  VALUES (p_eb3_case_id, p_dependent_id, (p_dependent_id IS NULL), left(coalesce(nullif(btrim(v_label), ''), 'Client'), 200), v_message, auth.uid())
  RETURNING id INTO v_id;

  INSERT INTO public.eb3_events (eb3_case_id, kind, body, client_visible)
  VALUES (p_eb3_case_id, 'family_update', 'Client asked for a correction: ' || coalesce(nullif(btrim(v_label), ''), 'Client'), false);
  RETURN v_id;
END;
$$;
REVOKE ALL ON FUNCTION public.portal_request_family_change(uuid, uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.portal_request_family_change(uuid, uuid, text) TO authenticated;

COMMIT;
