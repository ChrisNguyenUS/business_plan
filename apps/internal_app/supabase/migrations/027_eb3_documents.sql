-- 027_eb3_documents.sql
--
-- EB-3 client portal, slice B: Document Center.
-- Spec: docs/superpowers/specs/2026-12-06-eb3-portal-slice-b-documents-design.md
--
--   1. document_categories (admin-editable, two system rows)
--   2. eb3_document_requests (one row per document) + triggers
--   3. eb3_document_files (one row per uploaded version; never updated)
--   4. eb3_events: staff-only kind document_update + document_request_id
--   5. documents bucket: 10 MB, PDF/JPG/PNG; client insert/select policies
--   6. client RPCs: portal_my_documents, portal_record_document_file,
--      portal_add_other_document
--
-- Staff + admin only on every table. Clients reach the data through the
-- RPCs alone, and no RPC selects internal_note.

BEGIN;

-- ── 1. categories ────────────────────────────────────────────────────────
CREATE TABLE public.document_categories (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  system_key  text UNIQUE CHECK (system_key IS NULL OR system_key IN ('personal_identity', 'other')),
  name_en     text NOT NULL CHECK (char_length(btrim(name_en)) BETWEEN 1 AND 80),
  name_vi     text NOT NULL CHECK (char_length(btrim(name_vi)) BETWEEN 1 AND 80),
  position    integer NOT NULL DEFAULT 0 CHECK (position BETWEEN 0 AND 9999),
  archived    boolean NOT NULL DEFAULT false,
  created_at  timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT document_categories_system_not_archived CHECK (system_key IS NULL OR NOT archived)
);

INSERT INTO public.document_categories (system_key, name_en, name_vi, position) VALUES
  ('personal_identity', 'Personal Identity', 'Nhân thân', 10),
  (NULL, 'Immigration', 'Di trú', 20),
  (NULL, 'Agreements & Forms', 'Thỏa thuận & biểu mẫu', 30),
  (NULL, 'Supporting Evidence', 'Bằng chứng bổ sung', 40),
  (NULL, 'Manna Correspondence', 'Thư từ Manna', 50),
  ('other', 'Other', 'Khác', 60);

ALTER TABLE public.document_categories ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.document_categories FROM anon, PUBLIC, authenticated;
GRANT SELECT, INSERT, UPDATE ON TABLE public.document_categories TO authenticated;

CREATE POLICY "document_categories staff read" ON public.document_categories
  FOR SELECT TO authenticated USING ((SELECT public.is_staff_or_admin()));
CREATE POLICY "document_categories admin insert" ON public.document_categories
  FOR INSERT TO authenticated WITH CHECK ((SELECT public.is_admin()));
CREATE POLICY "document_categories admin update" ON public.document_categories
  FOR UPDATE TO authenticated USING ((SELECT public.is_admin())) WITH CHECK ((SELECT public.is_admin()));

-- ── 2. requests ──────────────────────────────────────────────────────────
CREATE TABLE public.eb3_document_requests (
  id                 uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  eb3_case_id        uuid NOT NULL REFERENCES public.eb3_cases(id) ON DELETE CASCADE,
  dependent_id       uuid REFERENCES public.eb3_dependents(id) ON DELETE NO ACTION,
  category_id        uuid NOT NULL REFERENCES public.document_categories(id) ON DELETE RESTRICT,
  direction          text NOT NULL CHECK (direction IN ('to_client', 'from_manna')),
  source             text NOT NULL DEFAULT 'staff' CHECK (source IN ('staff', 'client')),
  template_key       text CHECK (template_key IS NULL OR template_key IN ('passport', 'birth_certificate', 'police_clearance', 'photo', 'marriage_certificate')),
  title_en           text NOT NULL CHECK (char_length(btrim(title_en)) BETWEEN 1 AND 200),
  title_vi           text CHECK (title_vi IS NULL OR char_length(btrim(title_vi)) BETWEEN 1 AND 200),
  required           boolean NOT NULL DEFAULT true,
  requested_on       date NOT NULL DEFAULT (now() AT TIME ZONE 'America/Chicago')::date,
  due_on             date,
  instructions       text CHECK (instructions IS NULL OR char_length(instructions) <= 2000),
  status             text NOT NULL DEFAULT 'required' CHECK (status IN ('required', 'uploaded', 'under_review', 'approved', 'action_required', 'not_applicable')),
  review_note        text CHECK (review_note IS NULL OR char_length(review_note) <= 2000),
  internal_note      text CHECK (internal_note IS NULL OR char_length(internal_note) <= 2000),
  created_by         uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at         timestamptz NOT NULL DEFAULT now(),
  updated_at         timestamptz NOT NULL DEFAULT now(),
  -- moves only when something the client sees changes (same rule as eb3_milestones in 026)
  client_updated_at  timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT eb3_document_requests_manna_shape CHECK (direction = 'to_client' OR (source = 'staff' AND template_key IS NULL))
);

CREATE INDEX eb3_document_requests_case_idx ON public.eb3_document_requests (eb3_case_id);
CREATE INDEX eb3_document_requests_dependent_idx ON public.eb3_document_requests (dependent_id);
CREATE INDEX eb3_document_requests_category_idx ON public.eb3_document_requests (category_id);
CREATE INDEX eb3_document_requests_created_by_idx ON public.eb3_document_requests (created_by);
CREATE UNIQUE INDEX eb3_document_requests_template_idx
  ON public.eb3_document_requests (eb3_case_id, coalesce(dependent_id, '00000000-0000-0000-0000-000000000000'::uuid), template_key)
  WHERE template_key IS NOT NULL;

CREATE FUNCTION public.eb3_document_requests_touch()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  IF NEW.dependent_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM public.eb3_dependents d WHERE d.id = NEW.dependent_id AND d.eb3_case_id = NEW.eb3_case_id
  ) THEN
    RAISE EXCEPTION 'That person is not on this case.' USING ERRCODE = '23514';
  END IF;
  NEW.updated_at := now();
  IF TG_OP = 'INSERT' THEN
    NEW.created_by := coalesce(NEW.created_by, auth.uid());
    NEW.client_updated_at := now();
  ELSIF NEW.status IS DISTINCT FROM OLD.status
     OR NEW.review_note IS DISTINCT FROM OLD.review_note
     OR NEW.title_en IS DISTINCT FROM OLD.title_en
     OR NEW.title_vi IS DISTINCT FROM OLD.title_vi
     OR NEW.required IS DISTINCT FROM OLD.required
     OR NEW.due_on IS DISTINCT FROM OLD.due_on
     OR NEW.instructions IS DISTINCT FROM OLD.instructions
     OR NEW.category_id IS DISTINCT FROM OLD.category_id
     OR NEW.dependent_id IS DISTINCT FROM OLD.dependent_id THEN
    NEW.client_updated_at := now();
  ELSE
    NEW.client_updated_at := OLD.client_updated_at;
  END IF;
  RETURN NEW;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.eb3_document_requests_touch() FROM PUBLIC, anon, authenticated;

CREATE TRIGGER eb3_document_requests_touch
  BEFORE INSERT OR UPDATE ON public.eb3_document_requests
  FOR EACH ROW EXECUTE FUNCTION public.eb3_document_requests_touch();

ALTER TABLE public.eb3_document_requests ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.eb3_document_requests FROM anon, PUBLIC, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.eb3_document_requests TO authenticated;

CREATE POLICY "eb3_document_requests staff read" ON public.eb3_document_requests
  FOR SELECT TO authenticated USING ((SELECT public.is_staff_or_admin()));
CREATE POLICY "eb3_document_requests staff insert" ON public.eb3_document_requests
  FOR INSERT TO authenticated WITH CHECK ((SELECT public.is_staff_or_admin()));
CREATE POLICY "eb3_document_requests staff update" ON public.eb3_document_requests
  FOR UPDATE TO authenticated
  USING ((SELECT public.is_staff_or_admin())) WITH CHECK ((SELECT public.is_staff_or_admin()));
-- The delete policy reads eb3_document_files, so it is created in section 3.

-- ── 3. file versions ─────────────────────────────────────────────────────
CREATE TABLE public.eb3_document_files (
  id                 uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  request_id         uuid NOT NULL REFERENCES public.eb3_document_requests(id) ON DELETE CASCADE,
  storage_path       text NOT NULL UNIQUE
                     CHECK (storage_path ~ '^eb3/[0-9a-f-]{36}/[0-9a-f-]{36}/[0-9a-f-]{36}\.(pdf|jpg|png)$'),
  file_name          text NOT NULL CHECK (char_length(btrim(file_name)) BETWEEN 1 AND 200),
  mime_type          text NOT NULL CHECK (mime_type IN ('application/pdf', 'image/jpeg', 'image/png')),
  size_bytes         integer NOT NULL CHECK (size_bytes BETWEEN 1 AND 10485760),
  uploaded_by        uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  uploaded_by_staff  boolean NOT NULL,
  comment            text CHECK (comment IS NULL OR char_length(comment) <= 1000),
  created_at         timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX eb3_document_files_request_idx ON public.eb3_document_files (request_id);
CREATE INDEX eb3_document_files_uploaded_by_idx ON public.eb3_document_files (uploaded_by);

-- A file must sit in its own request's folder: eb3/<case>/<request>/...
CREATE FUNCTION public.eb3_document_files_check()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
DECLARE
  v_case uuid;
BEGIN
  SELECT r.eb3_case_id INTO v_case FROM public.eb3_document_requests r WHERE r.id = NEW.request_id;
  IF v_case IS NULL OR NEW.storage_path NOT LIKE 'eb3/' || v_case || '/' || NEW.request_id || '/%' THEN
    RAISE EXCEPTION 'The file path does not match its document.' USING ERRCODE = '23514';
  END IF;
  NEW.uploaded_by := coalesce(NEW.uploaded_by, auth.uid());
  RETURN NEW;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.eb3_document_files_check() FROM PUBLIC, anon, authenticated;

CREATE TRIGGER eb3_document_files_check
  BEFORE INSERT ON public.eb3_document_files
  FOR EACH ROW EXECUTE FUNCTION public.eb3_document_files_check();

ALTER TABLE public.eb3_document_files ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.eb3_document_files FROM anon, PUBLIC, authenticated;
GRANT SELECT, INSERT, DELETE ON TABLE public.eb3_document_files TO authenticated;

CREATE POLICY "eb3_document_files staff read" ON public.eb3_document_files
  FOR SELECT TO authenticated USING ((SELECT public.is_staff_or_admin()));
CREATE POLICY "eb3_document_files staff insert" ON public.eb3_document_files
  FOR INSERT TO authenticated WITH CHECK ((SELECT public.is_staff_or_admin()));
CREATE POLICY "eb3_document_files admin delete" ON public.eb3_document_files
  FOR DELETE TO authenticated USING ((SELECT public.is_admin()));

-- Staff may delete a request that has no files yet; admins may delete any.
CREATE POLICY "eb3_document_requests staff delete" ON public.eb3_document_requests
  FOR DELETE TO authenticated USING (
    (SELECT public.is_admin())
    OR ((SELECT public.is_staff_or_admin())
        AND NOT EXISTS (SELECT 1 FROM public.eb3_document_files f WHERE f.request_id = eb3_document_requests.id))
  );

-- ── 4. events ────────────────────────────────────────────────────────────
ALTER TABLE public.eb3_events
  ADD COLUMN document_request_id uuid REFERENCES public.eb3_document_requests(id) ON DELETE SET NULL;
CREATE INDEX eb3_events_document_request_idx ON public.eb3_events (document_request_id);

ALTER TABLE public.eb3_events DROP CONSTRAINT eb3_events_kind_check;
ALTER TABLE public.eb3_events DROP CONSTRAINT eb3_events_shape;
ALTER TABLE public.eb3_events
  ADD CONSTRAINT eb3_events_kind_check CHECK (kind IN ('stage_change', 'note', 'milestone_update', 'document_update')),
  ADD CONSTRAINT eb3_events_shape CHECK (
    (kind = 'stage_change' AND to_stage IS NOT NULL AND body IS NULL AND milestone_stage IS NULL AND document_request_id IS NULL)
    OR (kind = 'note' AND from_stage IS NULL AND to_stage IS NULL AND milestone_stage IS NULL AND document_request_id IS NULL AND char_length(btrim(body)) > 0)
    OR (kind = 'milestone_update' AND from_stage IS NULL AND to_stage IS NULL AND milestone_stage IS NOT NULL AND document_request_id IS NULL AND char_length(btrim(body)) > 0 AND NOT client_visible)
    OR (kind = 'document_update' AND from_stage IS NULL AND to_stage IS NULL AND milestone_stage IS NULL AND char_length(btrim(body)) > 0 AND NOT client_visible)
  );

-- ── 5. storage ───────────────────────────────────────────────────────────
UPDATE storage.buckets
   SET file_size_limit = 10485760,
       allowed_mime_types = ARRAY['application/pdf', 'image/jpeg', 'image/png']
 WHERE id = 'documents';

-- The caller's own case, an open to_client request, and a well-formed name.
-- Compared as text so a malformed name can never raise a cast error.
CREATE FUNCTION public.portal_can_upload_document(object_name text)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT object_name ~ '^eb3/[0-9a-f-]{36}/[0-9a-f-]{36}/[0-9a-f-]{36}\.(pdf|jpg|png)$'
     AND EXISTS (
       SELECT 1
         FROM public.eb3_document_requests r
         JOIN public.eb3_cases x ON x.id = r.eb3_case_id
         JOIN public.clients c ON c.id = x.client_id
        WHERE c.user_id = auth.uid()
          AND x.stage <> 'cancelled'
          AND r.direction = 'to_client'
          AND r.status IN ('required', 'uploaded', 'under_review', 'action_required')
          AND x.id::text = split_part(object_name, '/', 2)
          AND r.id::text = split_part(object_name, '/', 3)
     );
$$;
REVOKE ALL ON FUNCTION public.portal_can_upload_document(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.portal_can_upload_document(text) TO authenticated;

-- A recorded file version on one of the caller's own cases.
CREATE FUNCTION public.portal_can_read_document(object_name text)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT EXISTS (
    SELECT 1
      FROM public.eb3_document_files f
      JOIN public.eb3_document_requests r ON r.id = f.request_id
      JOIN public.eb3_cases x ON x.id = r.eb3_case_id
      JOIN public.clients c ON c.id = x.client_id
     WHERE f.storage_path = object_name
       AND c.user_id = auth.uid()
  );
$$;
REVOKE ALL ON FUNCTION public.portal_can_read_document(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.portal_can_read_document(text) TO authenticated;

-- Staff keep the 019 policies (read, upload, update; admin remove).
CREATE POLICY "documents bucket client upload" ON storage.objects
  FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'documents' AND public.portal_can_upload_document(name));
CREATE POLICY "documents bucket client read" ON storage.objects
  FOR SELECT TO authenticated
  USING (bucket_id = 'documents' AND public.portal_can_read_document(name));

-- ── 6. client RPCs ───────────────────────────────────────────────────────
CREATE FUNCTION public.portal_my_documents()
RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT coalesce(jsonb_agg(jsonb_build_object(
           'eb3_case_id', x.id,
           'people',
             jsonb_build_array(jsonb_build_object('id', NULL, 'name', concat_ws(' ', c.first_name, c.last_name), 'relation', 'principal'))
             || coalesce((
               SELECT jsonb_agg(jsonb_build_object('id', d.id, 'name', d.full_name, 'relation', d.relation)
                                ORDER BY d.relation DESC, d.full_name)
                 FROM public.eb3_dependents d
                WHERE d.eb3_case_id = x.id), '[]'::jsonb),
           'requests', coalesce((
             SELECT jsonb_agg(jsonb_build_object(
                      'id', r.id,
                      'dependent_id', r.dependent_id,
                      'category_en', k.name_en,
                      'category_vi', k.name_vi,
                      'direction', r.direction,
                      'source', r.source,
                      'title_en', r.title_en,
                      'title_vi', r.title_vi,
                      'required', r.required,
                      'requested_on', r.requested_on,
                      'due_on', r.due_on,
                      'instructions', r.instructions,
                      'status', r.status,
                      'review_note', r.review_note,
                      'client_updated_at', r.client_updated_at,
                      'files', coalesce((
                        SELECT jsonb_agg(jsonb_build_object(
                                 'id', f.id,
                                 'storage_path', f.storage_path,
                                 'file_name', f.file_name,
                                 'mime_type', f.mime_type,
                                 'size_bytes', f.size_bytes,
                                 'uploaded_by_staff', f.uploaded_by_staff,
                                 'comment', f.comment,
                                 'created_at', f.created_at)
                               ORDER BY f.created_at DESC)
                          FROM public.eb3_document_files f
                         WHERE f.request_id = r.id), '[]'::jsonb))
                    ORDER BY r.created_at)
               FROM public.eb3_document_requests r
               JOIN public.document_categories k ON k.id = r.category_id
              WHERE r.eb3_case_id = x.id), '[]'::jsonb))
         ORDER BY x.created_at DESC), '[]'::jsonb)
    FROM public.eb3_cases x
    JOIN public.clients c ON c.id = x.client_id
   WHERE c.user_id = auth.uid();
$$;
REVOKE ALL ON FUNCTION public.portal_my_documents() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.portal_my_documents() TO authenticated;

-- Called by the browser right after it uploaded the object itself.
CREATE FUNCTION public.portal_record_document_file(
  p_request_id uuid, p_storage_path text, p_file_name text, p_mime_type text, p_size_bytes integer, p_comment text
)
RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_case  uuid;
  v_title text;
  v_meta  jsonb;
  v_id    uuid;
BEGIN
  SELECT r.eb3_case_id, r.title_en INTO v_case, v_title
    FROM public.eb3_document_requests r
    JOIN public.eb3_cases x ON x.id = r.eb3_case_id
    JOIN public.clients c ON c.id = x.client_id
   WHERE r.id = p_request_id
     AND c.user_id = auth.uid()
     AND x.stage <> 'cancelled'
     AND r.direction = 'to_client'
     AND r.status IN ('required', 'uploaded', 'under_review', 'action_required')
     FOR UPDATE OF r;
  IF v_case IS NULL THEN
    RAISE EXCEPTION 'This document is not open for upload.' USING ERRCODE = '42501';
  END IF;
  IF p_storage_path NOT LIKE 'eb3/' || v_case || '/' || p_request_id || '/%' THEN
    RAISE EXCEPTION 'Wrong file path.' USING ERRCODE = '22023';
  END IF;

  SELECT o.metadata INTO v_meta
    FROM storage.objects o
   WHERE o.bucket_id = 'documents'
     AND o.name = p_storage_path
     AND o.owner_id = auth.uid()::text;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'The file was not uploaded.' USING ERRCODE = '22023';
  END IF;

  INSERT INTO public.eb3_document_files (request_id, storage_path, file_name, mime_type, size_bytes, uploaded_by, uploaded_by_staff, comment)
  VALUES (
    p_request_id,
    p_storage_path,
    coalesce(nullif(btrim(left(p_file_name, 200)), ''), 'document'),
    coalesce(v_meta->>'mimetype', p_mime_type),
    coalesce((v_meta->>'size')::integer, p_size_bytes),
    auth.uid(),
    false,
    nullif(btrim(left(p_comment, 1000)), '')
  )
  RETURNING id INTO v_id;

  UPDATE public.eb3_document_requests SET status = 'uploaded' WHERE id = p_request_id;
  INSERT INTO public.eb3_events (eb3_case_id, kind, document_request_id, body, client_visible)
  VALUES (v_case, 'document_update', p_request_id, 'Client uploaded a file: ' || v_title, false);
  RETURN v_id;
END;
$$;
REVOKE ALL ON FUNCTION public.portal_record_document_file(uuid, text, text, text, integer, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.portal_record_document_file(uuid, text, text, text, integer, text) TO authenticated;

-- A document the client adds themself ("Other"); optional, reviewed like the rest.
CREATE FUNCTION public.portal_add_other_document(p_eb3_case_id uuid, p_dependent_id uuid, p_title text)
RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_title text := btrim(coalesce(p_title, ''));
  v_id    uuid;
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM public.eb3_cases x JOIN public.clients c ON c.id = x.client_id
     WHERE x.id = p_eb3_case_id AND c.user_id = auth.uid() AND x.stage <> 'cancelled'
  ) THEN
    RAISE EXCEPTION 'Unknown case.' USING ERRCODE = '42501';
  END IF;
  IF p_dependent_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM public.eb3_dependents d WHERE d.id = p_dependent_id AND d.eb3_case_id = p_eb3_case_id
  ) THEN
    RAISE EXCEPTION 'Unknown person.' USING ERRCODE = '22023';
  END IF;
  IF char_length(v_title) NOT BETWEEN 1 AND 200 THEN
    RAISE EXCEPTION 'Name the document (1 to 200 characters).' USING ERRCODE = '22023';
  END IF;
  IF (SELECT count(*) FROM public.eb3_document_requests r
       WHERE r.eb3_case_id = p_eb3_case_id AND r.source = 'client') >= 50 THEN
    RAISE EXCEPTION 'Too many added documents on this case.' USING ERRCODE = '22023';
  END IF;

  INSERT INTO public.eb3_document_requests (eb3_case_id, dependent_id, category_id, direction, source, title_en, title_vi, required, created_by)
  SELECT p_eb3_case_id, p_dependent_id, k.id, 'to_client', 'client', v_title, v_title, false, auth.uid()
    FROM public.document_categories k
   WHERE k.system_key = 'other'
  RETURNING id INTO v_id;

  INSERT INTO public.eb3_events (eb3_case_id, kind, document_request_id, body, client_visible)
  VALUES (p_eb3_case_id, 'document_update', v_id, 'Client added a document: ' || v_title, false);
  RETURN v_id;
END;
$$;
REVOKE ALL ON FUNCTION public.portal_add_other_document(uuid, uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.portal_add_other_document(uuid, uuid, text) TO authenticated;

COMMIT;
