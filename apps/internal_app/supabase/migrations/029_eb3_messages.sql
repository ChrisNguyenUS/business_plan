-- 029_eb3_messages.sql
-- EB-3 portal slice D: one conversation per EB-3 case, plus the client's activity feed.
--   staff + admin  read / insert (as staff) / update read+email columns
--   admin          delete
--   client         only through the portal_* RPCs below (ownership: clients.user_id = auth.uid())
-- Spec: docs/superpowers/specs/2026-12-06-eb3-portal-slice-d-messages-design.md

BEGIN;

-- ── 1. table ─────────────────────────────────────────────────────────────
CREATE TABLE public.eb3_messages (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  eb3_case_id     uuid NOT NULL REFERENCES public.eb3_cases(id) ON DELETE CASCADE,
  sender          text NOT NULL CHECK (sender IN ('client', 'staff')),
  author_id       uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  body            text NOT NULL CHECK (char_length(btrim(body)) BETWEEN 1 AND 4000),
  created_at      timestamptz NOT NULL DEFAULT now(),
  client_read_at  timestamptz,
  staff_read_at   timestamptz,
  email_status    text CHECK (email_status IS NULL OR email_status IN ('sent', 'skipped', 'failed')),
  email_error     text CHECK (email_error IS NULL OR char_length(email_error) <= 500),
  CONSTRAINT eb3_messages_email_staff_only CHECK (sender = 'staff' OR (email_status IS NULL AND email_error IS NULL))
);

CREATE INDEX eb3_messages_case_created_idx ON public.eb3_messages (eb3_case_id, created_at DESC);
CREATE INDEX eb3_messages_author_id_idx ON public.eb3_messages (author_id);
CREATE INDEX eb3_messages_unread_client_idx ON public.eb3_messages (eb3_case_id) WHERE sender = 'client' AND staff_read_at IS NULL;

-- Insert: author, trimmed body and server time are always set here. Update: only the
-- read and email columns may change; author_id may only become NULL (ON DELETE SET NULL
-- from profiles), otherwise deleting a staff profile would fail.
CREATE FUNCTION public.eb3_messages_touch()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    NEW.author_id := auth.uid();
    NEW.body := btrim(NEW.body);
    NEW.created_at := now();
    NEW.client_read_at := NULL;
    NEW.staff_read_at := NULL;
    NEW.email_status := NULL;
    NEW.email_error := NULL;
    RETURN NEW;
  END IF;
  IF NEW.id IS DISTINCT FROM OLD.id
     OR NEW.eb3_case_id IS DISTINCT FROM OLD.eb3_case_id
     OR NEW.sender IS DISTINCT FROM OLD.sender
     OR NEW.body IS DISTINCT FROM OLD.body
     OR NEW.created_at IS DISTINCT FROM OLD.created_at
     OR (NEW.author_id IS DISTINCT FROM OLD.author_id AND NEW.author_id IS NOT NULL) THEN
    RAISE EXCEPTION 'A message cannot be changed.' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.eb3_messages_touch() FROM PUBLIC, anon, authenticated;

CREATE TRIGGER eb3_messages_touch
  BEFORE INSERT OR UPDATE ON public.eb3_messages
  FOR EACH ROW EXECUTE FUNCTION public.eb3_messages_touch();

ALTER TABLE public.eb3_messages ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.eb3_messages FROM anon, PUBLIC, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.eb3_messages TO authenticated;

CREATE POLICY "eb3_messages staff read" ON public.eb3_messages
  FOR SELECT TO authenticated USING ((SELECT public.is_staff_or_admin()));
CREATE POLICY "eb3_messages staff insert" ON public.eb3_messages
  FOR INSERT TO authenticated WITH CHECK ((SELECT public.is_staff_or_admin()) AND sender = 'staff');
CREATE POLICY "eb3_messages staff update" ON public.eb3_messages
  FOR UPDATE TO authenticated
  USING ((SELECT public.is_staff_or_admin())) WITH CHECK ((SELECT public.is_staff_or_admin()));
CREATE POLICY "eb3_messages admin delete" ON public.eb3_messages
  FOR DELETE TO authenticated USING ((SELECT public.is_admin()));

-- ── 2. client RPCs ───────────────────────────────────────────────────────
CREATE FUNCTION public.portal_my_messages(p_eb3_case_id uuid, p_before timestamptz DEFAULT NULL)
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_stage text;
BEGIN
  SELECT x.stage INTO v_stage
    FROM public.eb3_cases x JOIN public.clients c ON c.id = x.client_id
   WHERE x.id = p_eb3_case_id AND c.user_id = auth.uid();
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Unknown case.' USING ERRCODE = '42501';
  END IF;
  RETURN jsonb_build_object(
    'eb3_case_id', p_eb3_case_id,
    'stage', v_stage,
    'unread', (SELECT count(*) FROM public.eb3_messages m
                WHERE m.eb3_case_id = p_eb3_case_id AND m.sender = 'staff' AND m.client_read_at IS NULL),
    'messages', coalesce((
      SELECT jsonb_agg(jsonb_build_object(
               'id', q.id,
               'sender', q.sender,
               'author_name', q.author_name,
               'body', q.body,
               'created_at', q.created_at,
               'read', q.is_read)
             ORDER BY q.created_at, q.id)
        FROM (SELECT m.id, m.sender, m.body, m.created_at,
                     CASE WHEN m.sender = 'staff' THEN
                       coalesce(nullif(btrim(p.first_name), ''), nullif(split_part(btrim(p.full_name), ' ', 1), ''), 'Manna')
                     END AS author_name,
                     CASE WHEN m.sender = 'staff' THEN m.client_read_at IS NOT NULL
                          ELSE m.staff_read_at IS NOT NULL END AS is_read
                FROM public.eb3_messages m
                LEFT JOIN public.profiles p ON p.id = m.author_id
               WHERE m.eb3_case_id = p_eb3_case_id
                 AND (p_before IS NULL OR m.created_at < p_before)
               ORDER BY m.created_at DESC, m.id DESC
               LIMIT 100) q), '[]'::jsonb));
END;
$$;
REVOKE ALL ON FUNCTION public.portal_my_messages(uuid, timestamptz) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.portal_my_messages(uuid, timestamptz) TO authenticated;

CREATE FUNCTION public.portal_unread_messages()
RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT coalesce(jsonb_agg(jsonb_build_object(
           'eb3_case_id', x.id,
           'unread', (SELECT count(*) FROM public.eb3_messages m
                       WHERE m.eb3_case_id = x.id AND m.sender = 'staff' AND m.client_read_at IS NULL))
         ORDER BY x.created_at DESC), '[]'::jsonb)
    FROM public.eb3_cases x
    JOIN public.clients c ON c.id = x.client_id
   WHERE c.user_id = auth.uid();
$$;
REVOKE ALL ON FUNCTION public.portal_unread_messages() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.portal_unread_messages() TO authenticated;

CREATE FUNCTION public.portal_send_message(p_eb3_case_id uuid, p_body text)
RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_body text := btrim(coalesce(p_body, ''));
  v_id   uuid;
BEGIN
  PERFORM 1
     FROM public.eb3_cases x JOIN public.clients c ON c.id = x.client_id
    WHERE x.id = p_eb3_case_id AND c.user_id = auth.uid() AND x.stage <> 'cancelled';
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Unknown case.' USING ERRCODE = '42501';
  END IF;
  IF char_length(v_body) NOT BETWEEN 1 AND 4000 THEN
    RAISE EXCEPTION 'Write a message (1 to 4000 characters).' USING ERRCODE = '22023';
  END IF;
  IF (SELECT count(*) FROM public.eb3_messages m
       WHERE m.eb3_case_id = p_eb3_case_id AND m.sender = 'client'
         AND m.created_at > now() - interval '1 hour') >= 30 THEN
    RAISE EXCEPTION 'Too many messages. Please wait a little.' USING ERRCODE = '22023';
  END IF;

  INSERT INTO public.eb3_messages (eb3_case_id, sender, body)
  VALUES (p_eb3_case_id, 'client', v_body)
  RETURNING id INTO v_id;
  RETURN v_id;
END;
$$;
REVOKE ALL ON FUNCTION public.portal_send_message(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.portal_send_message(uuid, text) TO authenticated;

CREATE FUNCTION public.portal_mark_messages_read(p_eb3_case_id uuid)
RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_count integer;
BEGIN
  PERFORM 1
     FROM public.eb3_cases x JOIN public.clients c ON c.id = x.client_id
    WHERE x.id = p_eb3_case_id AND c.user_id = auth.uid();
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Unknown case.' USING ERRCODE = '42501';
  END IF;
  UPDATE public.eb3_messages m
     SET client_read_at = now()
   WHERE m.eb3_case_id = p_eb3_case_id AND m.sender = 'staff' AND m.client_read_at IS NULL;
  GET DIAGNOSTICS v_count = ROW_COUNT;
  RETURN v_count;
END;
$$;
REVOKE ALL ON FUNCTION public.portal_mark_messages_read(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.portal_mark_messages_read(uuid) TO authenticated;

-- Activity reads the tables that already hold the facts; nothing staff-only is selected.
CREATE FUNCTION public.portal_my_activity(p_eb3_case_id uuid, p_before timestamptz DEFAULT NULL)
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  PERFORM 1
     FROM public.eb3_cases x JOIN public.clients c ON c.id = x.client_id
    WHERE x.id = p_eb3_case_id AND c.user_id = auth.uid();
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Unknown case.' USING ERRCODE = '42501';
  END IF;
  RETURN coalesce((
    SELECT jsonb_agg(jsonb_build_object(
             'id', a.id, 'kind', a.kind, 'at', a.at, 'stage', a.stage,
             'title_en', a.title_en, 'title_vi', a.title_vi, 'person', a.person,
             'status', a.status, 'detail', a.detail, 'link', a.link)
           ORDER BY a.at DESC, a.id DESC)
      FROM (
        SELECT u.*
          FROM (
            SELECT 'e-' || e.id AS id,
                   CASE e.kind WHEN 'stage_change' THEN 'stage' ELSE 'note' END AS kind,
                   e.created_at AS at,
                   CASE WHEN e.kind = 'stage_change' THEN e.to_stage END AS stage,
                   NULL::text AS title_en, NULL::text AS title_vi, NULL::text AS person, NULL::text AS status,
                   CASE WHEN e.kind = 'note' THEN e.body END AS detail,
                   'case'::text AS link
              FROM public.eb3_events e
             WHERE e.eb3_case_id = p_eb3_case_id AND e.client_visible AND e.kind IN ('stage_change', 'note')
            UNION ALL
            SELECT 'm-' || m.stage, 'milestone', m.client_updated_at, m.stage,
                   NULL, NULL, NULL, NULL, m.client_note, 'case'
              FROM public.eb3_milestones m
             WHERE m.eb3_case_id = p_eb3_case_id AND (m.client_note IS NOT NULL OR m.completed_on IS NOT NULL)
            UNION ALL
            SELECT 'rq-' || r.id, 'document_requested', r.created_at, NULL,
                   r.title_en, r.title_vi, d.full_name, NULL, NULL, 'documents'
              FROM public.eb3_document_requests r
              LEFT JOIN public.eb3_dependents d ON d.id = r.dependent_id
             WHERE r.eb3_case_id = p_eb3_case_id AND r.direction = 'to_client' AND r.source = 'staff'
               AND r.status <> 'not_applicable'
            UNION ALL
            SELECT 'f-' || f.id,
                   CASE WHEN f.uploaded_by_staff THEN 'document_shared' ELSE 'document_uploaded' END,
                   f.created_at, NULL, r.title_en, r.title_vi, d.full_name, NULL, NULL, 'documents'
              FROM public.eb3_document_files f
              JOIN public.eb3_document_requests r ON r.id = f.request_id
              LEFT JOIN public.eb3_dependents d ON d.id = r.dependent_id
             WHERE r.eb3_case_id = p_eb3_case_id AND r.status <> 'not_applicable'
               AND (NOT f.uploaded_by_staff OR r.direction = 'from_manna')
            UNION ALL
            SELECT 'rv-' || r.id, 'document_reviewed', r.client_updated_at, NULL,
                   r.title_en, r.title_vi, d.full_name, r.status,
                   CASE WHEN r.status = 'action_required' THEN r.review_note END, 'documents'
              FROM public.eb3_document_requests r
              LEFT JOIN public.eb3_dependents d ON d.id = r.dependent_id
             WHERE r.eb3_case_id = p_eb3_case_id AND r.status IN ('approved', 'action_required')
            UNION ALL
            SELECT 'fr-' || q.id, 'family_resolved', q.resolved_at, NULL,
                   q.person_label, q.person_label, NULL, NULL, q.staff_reply, 'family'
              FROM public.eb3_family_change_requests q
             WHERE q.eb3_case_id = p_eb3_case_id AND q.status = 'resolved' AND q.resolved_at IS NOT NULL
            UNION ALL
            SELECT 'ms-' || s.id, 'message', s.created_at, NULL,
                   NULL, NULL, NULL, NULL, NULL, 'messages'
              FROM public.eb3_messages s
             WHERE s.eb3_case_id = p_eb3_case_id AND s.sender = 'staff'
          ) u
         -- <= (not <): rows written in one transaction share a timestamp; the
         -- portal de-duplicates by id (mergeActivity), so none is skipped at a page edge.
         WHERE p_before IS NULL OR u.at <= p_before
         ORDER BY u.at DESC, u.id DESC
         LIMIT 50
      ) a), '[]'::jsonb);
END;
$$;
REVOKE ALL ON FUNCTION public.portal_my_activity(uuid, timestamptz) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.portal_my_activity(uuid, timestamptz) TO authenticated;

COMMIT;
