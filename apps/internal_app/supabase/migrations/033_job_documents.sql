-- 033_job_documents.sql
--
-- Client portal, slice F3: documents per service (job).
-- Spec: docs/superpowers/specs/2026-12-07-client-portal-slice-f3-service-documents-design.md
--
--   1. job_document_requests (one row per document) + touch trigger
--   2. job_document_files (one row per uploaded version; never updated)
--   3. documents bucket: staff policies keep jobs/ for admins; client job policies
--   4. client RPCs: portal_my_job_documents, portal_record_job_document_file,
--      portal_add_other_job_document, portal_job_document_counts
--
-- Admin-only for staff, like jobs (010) and job messages (032). Clients reach
-- the data through the RPCs alone; no RPC returns internal_note, created_by
-- or uploaded_by. The EB-3 document tables, functions and the 027 client
-- storage policies are not changed.

BEGIN;

-- ── 1. requests ──────────────────────────────────────────────────────────
CREATE TABLE public.job_document_requests (
  id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  job_id            uuid NOT NULL REFERENCES public.jobs(id) ON DELETE CASCADE,
  direction         text NOT NULL CHECK (direction IN ('to_client', 'from_manna')),
  source            text NOT NULL DEFAULT 'staff' CHECK (source IN ('staff', 'client')),
  title_en          text NOT NULL CHECK (char_length(btrim(title_en)) BETWEEN 1 AND 200),
  title_vi          text CHECK (title_vi IS NULL OR char_length(btrim(title_vi)) BETWEEN 1 AND 200),
  instructions      text CHECK (instructions IS NULL OR char_length(instructions) <= 2000),
  due_on            date,
  status            text NOT NULL DEFAULT 'required'
                    CHECK (status IN ('required', 'uploaded', 'under_review', 'approved', 'action_required', 'not_applicable')),
  review_note       text CHECK (review_note IS NULL OR char_length(review_note) <= 2000),
  internal_note     text CHECK (internal_note IS NULL OR char_length(internal_note) <= 2000),
  created_by        uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at        timestamptz NOT NULL DEFAULT now(),
  updated_at        timestamptz NOT NULL DEFAULT now(),
  client_updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT job_document_requests_manna_shape CHECK (direction = 'to_client' OR source = 'staff')
);

CREATE INDEX job_document_requests_job_idx ON public.job_document_requests (job_id);
CREATE INDEX job_document_requests_created_by_idx ON public.job_document_requests (created_by);
CREATE INDEX job_document_requests_new_idx ON public.job_document_requests (job_id) WHERE status = 'uploaded';

CREATE FUNCTION public.job_document_requests_touch()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  NEW.updated_at := now();
  IF TG_OP = 'INSERT' THEN
    NEW.created_by := coalesce(NEW.created_by, auth.uid());
    NEW.client_updated_at := now();
    RETURN NEW;
  END IF;
  IF NEW.id IS DISTINCT FROM OLD.id
     OR NEW.job_id IS DISTINCT FROM OLD.job_id
     OR NEW.direction IS DISTINCT FROM OLD.direction
     OR NEW.source IS DISTINCT FROM OLD.source THEN
    RAISE EXCEPTION 'A document cannot move to another service or change direction.' USING ERRCODE = '23514';
  END IF;
  IF NEW.title_en IS DISTINCT FROM OLD.title_en
     OR NEW.title_vi IS DISTINCT FROM OLD.title_vi
     OR NEW.instructions IS DISTINCT FROM OLD.instructions
     OR NEW.due_on IS DISTINCT FROM OLD.due_on
     OR NEW.status IS DISTINCT FROM OLD.status
     OR NEW.review_note IS DISTINCT FROM OLD.review_note THEN
    NEW.client_updated_at := now();
  ELSE
    NEW.client_updated_at := OLD.client_updated_at;
  END IF;
  RETURN NEW;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.job_document_requests_touch() FROM PUBLIC, anon, authenticated;

CREATE TRIGGER job_document_requests_touch
  BEFORE INSERT OR UPDATE ON public.job_document_requests
  FOR EACH ROW EXECUTE FUNCTION public.job_document_requests_touch();

ALTER TABLE public.job_document_requests ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.job_document_requests FROM anon, PUBLIC, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.job_document_requests TO authenticated;

CREATE POLICY "job_document_requests admin read" ON public.job_document_requests
  FOR SELECT TO authenticated USING ((SELECT public.is_admin()));
CREATE POLICY "job_document_requests admin insert" ON public.job_document_requests
  FOR INSERT TO authenticated WITH CHECK ((SELECT public.is_admin()));
CREATE POLICY "job_document_requests admin update" ON public.job_document_requests
  FOR UPDATE TO authenticated
  USING ((SELECT public.is_admin())) WITH CHECK ((SELECT public.is_admin()));
CREATE POLICY "job_document_requests admin delete" ON public.job_document_requests
  FOR DELETE TO authenticated USING ((SELECT public.is_admin()));

-- ── 2. file versions ─────────────────────────────────────────────────────
CREATE TABLE public.job_document_files (
  id                 uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  request_id         uuid NOT NULL REFERENCES public.job_document_requests(id) ON DELETE CASCADE,
  storage_path       text NOT NULL UNIQUE
                     CHECK (storage_path ~ '^jobs/[0-9a-f-]{36}/[0-9a-f-]{36}/[0-9a-f-]{36}\.(pdf|jpg|png)$'),
  file_name          text NOT NULL CHECK (char_length(btrim(file_name)) BETWEEN 1 AND 200),
  mime_type          text NOT NULL CHECK (mime_type IN ('application/pdf', 'image/jpeg', 'image/png')),
  size_bytes         integer NOT NULL CHECK (size_bytes BETWEEN 1 AND 10485760),
  uploaded_by        uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  uploaded_by_staff  boolean NOT NULL,
  comment            text CHECK (comment IS NULL OR char_length(comment) <= 1000),
  created_at         timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX job_document_files_request_idx ON public.job_document_files (request_id, created_at DESC);
CREATE INDEX job_document_files_uploaded_by_idx ON public.job_document_files (uploaded_by);

-- A file must sit in its own request's folder: jobs/<job>/<request>/...
CREATE FUNCTION public.job_document_files_check()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
DECLARE
  v_job uuid;
BEGIN
  SELECT r.job_id INTO v_job FROM public.job_document_requests r WHERE r.id = NEW.request_id;
  IF v_job IS NULL OR NEW.storage_path NOT LIKE 'jobs/' || v_job || '/' || NEW.request_id || '/%' THEN
    RAISE EXCEPTION 'The file path does not match its document.' USING ERRCODE = '23514';
  END IF;
  NEW.uploaded_by := coalesce(NEW.uploaded_by, auth.uid());
  RETURN NEW;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.job_document_files_check() FROM PUBLIC, anon, authenticated;

CREATE TRIGGER job_document_files_check
  BEFORE INSERT ON public.job_document_files
  FOR EACH ROW EXECUTE FUNCTION public.job_document_files_check();

ALTER TABLE public.job_document_files ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.job_document_files FROM anon, PUBLIC, authenticated;
GRANT SELECT, INSERT, DELETE ON TABLE public.job_document_files TO authenticated;

CREATE POLICY "job_document_files admin read" ON public.job_document_files
  FOR SELECT TO authenticated USING ((SELECT public.is_admin()));
CREATE POLICY "job_document_files admin insert" ON public.job_document_files
  FOR INSERT TO authenticated WITH CHECK ((SELECT public.is_admin()));
CREATE POLICY "job_document_files admin delete" ON public.job_document_files
  FOR DELETE TO authenticated USING ((SELECT public.is_admin()));

-- ── 3. storage ───────────────────────────────────────────────────────────
-- The 019 staff policies, re-created with the same names: a jobs/ object needs
-- an admin; eb3/ objects keep staff access. The 019 admin delete policy stays as is.
DROP POLICY "documents bucket staff read" ON storage.objects;
CREATE POLICY "documents bucket staff read" ON storage.objects
  FOR SELECT TO authenticated
  USING (bucket_id = 'documents' AND (SELECT public.is_staff_or_admin())
         AND (name NOT LIKE 'jobs/%' OR (SELECT public.is_admin())));

DROP POLICY "documents bucket staff upload" ON storage.objects;
CREATE POLICY "documents bucket staff upload" ON storage.objects
  FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'documents' AND (SELECT public.is_staff_or_admin())
              AND (name NOT LIKE 'jobs/%' OR (SELECT public.is_admin())));

DROP POLICY "documents bucket staff update" ON storage.objects;
CREATE POLICY "documents bucket staff update" ON storage.objects
  FOR UPDATE TO authenticated
  USING (bucket_id = 'documents' AND (SELECT public.is_staff_or_admin())
         AND (name NOT LIKE 'jobs/%' OR (SELECT public.is_admin())))
  WITH CHECK (bucket_id = 'documents' AND (SELECT public.is_staff_or_admin())
              AND (name NOT LIKE 'jobs/%' OR (SELECT public.is_admin())));

-- The caller's own job, an open to_client request, and a well-formed name.
-- Compared as text so a malformed name can never raise a cast error.
CREATE FUNCTION public.portal_can_upload_job_document(object_name text)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT object_name ~ '^jobs/[0-9a-f-]{36}/[0-9a-f-]{36}/[0-9a-f-]{36}\.(pdf|jpg|png)$'
     AND EXISTS (
       SELECT 1
         FROM public.job_document_requests r
         JOIN public.jobs j ON j.id = r.job_id
         JOIN public.clients c ON c.id = j.client_id
        WHERE c.user_id = auth.uid()
          AND r.direction = 'to_client'
          AND r.status IN ('required', 'uploaded', 'under_review', 'action_required')
          AND j.id::text = split_part(object_name, '/', 2)
          AND r.id::text = split_part(object_name, '/', 3)
     );
$$;
REVOKE ALL ON FUNCTION public.portal_can_upload_job_document(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.portal_can_upload_job_document(text) TO authenticated;

-- A recorded file version (either direction) on one of the caller's own jobs.
CREATE FUNCTION public.portal_can_read_job_document(object_name text)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT EXISTS (
    SELECT 1
      FROM public.job_document_files f
      JOIN public.job_document_requests r ON r.id = f.request_id
      JOIN public.jobs j ON j.id = r.job_id
      JOIN public.clients c ON c.id = j.client_id
     WHERE f.storage_path = object_name
       AND c.user_id = auth.uid()
  );
$$;
REVOKE ALL ON FUNCTION public.portal_can_read_job_document(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.portal_can_read_job_document(text) TO authenticated;

CREATE POLICY "documents bucket client upload job" ON storage.objects
  FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'documents' AND public.portal_can_upload_job_document(name));
CREATE POLICY "documents bucket client read job" ON storage.objects
  FOR SELECT TO authenticated
  USING (bucket_id = 'documents' AND public.portal_can_read_job_document(name));

-- ── 4. client RPCs ───────────────────────────────────────────────────────
-- Requests the client owes first, then Manna's documents that have a file.
CREATE FUNCTION public.portal_my_job_documents(p_job_id uuid)
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM public.jobs j JOIN public.clients c ON c.id = j.client_id
     WHERE j.id = p_job_id AND c.user_id = auth.uid()
  ) THEN
    RAISE EXCEPTION 'Unknown service.' USING ERRCODE = '42501';
  END IF;
  RETURN jsonb_build_object(
    'job_id', p_job_id,
    'requests', coalesce((
      SELECT jsonb_agg(jsonb_build_object(
               'id', r.id,
               'direction', r.direction,
               'source', r.source,
               'title_en', r.title_en,
               'title_vi', r.title_vi,
               'instructions', r.instructions,
               'due_on', r.due_on,
               'status', r.status,
               'review_note', r.review_note,
               'updated_at', r.client_updated_at,
               'files', coalesce((
                 SELECT jsonb_agg(jsonb_build_object(
                          'id', f.id,
                          'file_name', f.file_name,
                          'mime_type', f.mime_type,
                          'size_bytes', f.size_bytes,
                          'storage_path', f.storage_path,
                          'uploaded_by_staff', f.uploaded_by_staff,
                          'comment', f.comment,
                          'created_at', f.created_at)
                        ORDER BY f.created_at DESC)
                   FROM public.job_document_files f
                  WHERE f.request_id = r.id), '[]'::jsonb))
             ORDER BY (r.direction = 'from_manna'), r.created_at)
        FROM public.job_document_requests r
       WHERE r.job_id = p_job_id
         AND (r.direction = 'to_client' OR EXISTS (SELECT 1 FROM public.job_document_files f WHERE f.request_id = r.id))
    ), '[]'::jsonb));
END;
$$;
REVOKE ALL ON FUNCTION public.portal_my_job_documents(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.portal_my_job_documents(uuid) TO authenticated;

-- Called by the browser right after it uploaded the object itself.
CREATE FUNCTION public.portal_record_job_document_file(
  p_request_id uuid, p_storage_path text, p_file_name text, p_mime_type text, p_size_bytes integer, p_comment text
)
RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_job  uuid;
  v_meta jsonb;
  v_id   uuid;
BEGIN
  SELECT r.job_id INTO v_job
    FROM public.job_document_requests r
    JOIN public.jobs j ON j.id = r.job_id
    JOIN public.clients c ON c.id = j.client_id
   WHERE r.id = p_request_id
     AND c.user_id = auth.uid()
     AND r.direction = 'to_client'
     AND r.status IN ('required', 'uploaded', 'under_review', 'action_required')
     FOR UPDATE OF r;
  IF v_job IS NULL THEN
    RAISE EXCEPTION 'This document is not open for upload.' USING ERRCODE = '42501';
  END IF;
  IF p_storage_path IS NULL OR p_storage_path NOT LIKE 'jobs/' || v_job || '/' || p_request_id || '/%' THEN
    RAISE EXCEPTION 'Wrong file path.' USING ERRCODE = '22023';
  END IF;

  SELECT o.metadata INTO v_meta
    FROM storage.objects o
   WHERE o.bucket_id = 'documents'
     AND o.name = p_storage_path
     AND o.owner_id = auth.uid()::text;
  IF NOT FOUND
     OR (v_meta->>'size' IS NOT NULL AND (v_meta->>'size')::bigint <> p_size_bytes)
     OR (v_meta->>'mimetype' IS NOT NULL AND v_meta->>'mimetype' <> p_mime_type) THEN
    RAISE EXCEPTION 'The file was not uploaded.' USING ERRCODE = '22023';
  END IF;

  INSERT INTO public.job_document_files (request_id, storage_path, file_name, mime_type, size_bytes, uploaded_by, uploaded_by_staff, comment)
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

  UPDATE public.job_document_requests SET status = 'uploaded' WHERE id = p_request_id;
  RETURN v_id;
END;
$$;
REVOKE ALL ON FUNCTION public.portal_record_job_document_file(uuid, text, text, text, integer, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.portal_record_job_document_file(uuid, text, text, text, integer, text) TO authenticated;

-- A document the client adds themself ("Add another document"); any job status.
CREATE FUNCTION public.portal_add_other_job_document(p_job_id uuid, p_title text)
RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_title text := btrim(coalesce(p_title, ''));
  v_id    uuid;
BEGIN
  PERFORM 1 FROM public.jobs j JOIN public.clients c ON c.id = j.client_id
   WHERE j.id = p_job_id AND c.user_id = auth.uid()
     FOR UPDATE OF j;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Unknown service.' USING ERRCODE = '42501';
  END IF;
  IF char_length(v_title) NOT BETWEEN 1 AND 200 THEN
    RAISE EXCEPTION 'Name the document (1 to 200 characters).' USING ERRCODE = '22023';
  END IF;
  IF (SELECT count(*) FROM public.job_document_requests r
       WHERE r.job_id = p_job_id AND r.source = 'client') >= 50 THEN
    RAISE EXCEPTION 'Too many added documents on this service.' USING ERRCODE = '22023';
  END IF;

  INSERT INTO public.job_document_requests (job_id, direction, source, title_en, title_vi, created_by)
  VALUES (p_job_id, 'to_client', 'client', v_title, v_title, auth.uid())
  RETURNING id INTO v_id;
  RETURN v_id;
END;
$$;
REVOKE ALL ON FUNCTION public.portal_add_other_job_document(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.portal_add_other_job_document(uuid, text) TO authenticated;

-- Documents the client still has to submit, per job (newest job first).
CREATE FUNCTION public.portal_job_document_counts()
RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT coalesce(jsonb_agg(jsonb_build_object(
           'job_id', j.id,
           'due', (SELECT count(*) FROM public.job_document_requests r
                    WHERE r.job_id = j.id AND r.direction = 'to_client'
                      AND r.status IN ('required', 'action_required')))
         ORDER BY j.created_at DESC), '[]'::jsonb)
    FROM public.jobs j
    JOIN public.clients c ON c.id = j.client_id
   WHERE c.user_id = auth.uid();
$$;
REVOKE ALL ON FUNCTION public.portal_job_document_counts() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.portal_job_document_counts() TO authenticated;

COMMIT;
