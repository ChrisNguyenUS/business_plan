-- 032_job_messages.sql
-- Client portal slice F2: one conversation per service (job). Job messages live in
-- public.eb3_messages next to EB-3 messages (the table keeps its name): every row belongs to
-- exactly one EB-3 case (eb3_case_id) or one job (job_id). The EB-3 portal functions are not
-- changed (they filter by eb3_case_id); four new portal functions serve job conversations.
-- Table grants are unchanged. The three staff policies (029) are re-created so job rows need an
-- admin (jobs are admin-only since 010); EB-3 rows keep staff access.
-- Spec: docs/superpowers/specs/2026-12-07-client-portal-slice-f2-service-messages-design.md

BEGIN;

-- ── 1. table ─────────────────────────────────────────────────────────────
ALTER TABLE public.eb3_messages
  ADD COLUMN job_id uuid REFERENCES public.jobs(id) ON DELETE CASCADE,
  ALTER COLUMN eb3_case_id DROP NOT NULL,
  ADD CONSTRAINT eb3_messages_one_thread CHECK (num_nonnulls(eb3_case_id, job_id) = 1);

-- Jobs are admin-only (010): a job conversation is admin-only too. EB-3 rows keep 029's staff access.
DROP POLICY "eb3_messages staff read" ON public.eb3_messages;
CREATE POLICY "eb3_messages staff read" ON public.eb3_messages
  FOR SELECT TO authenticated
  USING ((SELECT public.is_staff_or_admin()) AND (job_id IS NULL OR (SELECT public.is_admin())));
DROP POLICY "eb3_messages staff insert" ON public.eb3_messages;
CREATE POLICY "eb3_messages staff insert" ON public.eb3_messages
  FOR INSERT TO authenticated
  WITH CHECK ((SELECT public.is_staff_or_admin()) AND sender = 'staff' AND (job_id IS NULL OR (SELECT public.is_admin())));
DROP POLICY "eb3_messages staff update" ON public.eb3_messages;
CREATE POLICY "eb3_messages staff update" ON public.eb3_messages
  FOR UPDATE TO authenticated
  USING ((SELECT public.is_staff_or_admin()) AND (job_id IS NULL OR (SELECT public.is_admin())))
  WITH CHECK ((SELECT public.is_staff_or_admin()) AND (job_id IS NULL OR (SELECT public.is_admin())));

CREATE INDEX eb3_messages_job_created_idx ON public.eb3_messages (job_id, created_at DESC) WHERE job_id IS NOT NULL;
CREATE INDEX eb3_messages_unread_client_job_idx ON public.eb3_messages (job_id) WHERE job_id IS NOT NULL AND sender = 'client' AND staff_read_at IS NULL;

-- Same as 029 plus job_id in the "cannot be changed" list.
CREATE OR REPLACE FUNCTION public.eb3_messages_touch()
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
     OR NEW.job_id IS DISTINCT FROM OLD.job_id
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

-- ── 2. client RPCs for job conversations ─────────────────────────────────
CREATE FUNCTION public.portal_my_job_messages(p_job_id uuid, p_before timestamptz DEFAULT NULL)
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  PERFORM 1
     FROM public.jobs j
     JOIN public.clients c ON c.id = j.client_id
    WHERE j.id = p_job_id AND c.user_id = auth.uid();
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Unknown service.' USING ERRCODE = '42501';
  END IF;
  RETURN jsonb_build_object(
    'job_id', p_job_id,
    'unread', (SELECT count(*) FROM public.eb3_messages m
                WHERE m.job_id = p_job_id AND m.sender = 'staff' AND m.client_read_at IS NULL),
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
               WHERE m.job_id = p_job_id
                 AND (p_before IS NULL OR m.created_at < p_before)
               ORDER BY m.created_at DESC, m.id DESC
               LIMIT 100) q), '[]'::jsonb));
END;
$$;
REVOKE ALL ON FUNCTION public.portal_my_job_messages(uuid, timestamptz) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.portal_my_job_messages(uuid, timestamptz) TO authenticated;

CREATE FUNCTION public.portal_unread_job_messages()
RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT coalesce(jsonb_agg(jsonb_build_object(
           'job_id', j.id,
           'unread', (SELECT count(*) FROM public.eb3_messages m
                       WHERE m.job_id = j.id AND m.sender = 'staff' AND m.client_read_at IS NULL))
         ORDER BY j.created_at DESC), '[]'::jsonb)
    FROM public.jobs j
    JOIN public.clients c ON c.id = j.client_id
   WHERE c.user_id = auth.uid();
$$;
REVOKE ALL ON FUNCTION public.portal_unread_job_messages() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.portal_unread_job_messages() TO authenticated;

-- Completed jobs stay open: there is no closed state for a service conversation.
CREATE FUNCTION public.portal_send_job_message(p_job_id uuid, p_body text)
RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_body text := btrim(coalesce(p_body, ''));
  v_id   uuid;
BEGIN
  PERFORM 1
     FROM public.jobs j
     JOIN public.clients c ON c.id = j.client_id
    WHERE j.id = p_job_id AND c.user_id = auth.uid();
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Unknown service.' USING ERRCODE = '42501';
  END IF;
  IF char_length(v_body) NOT BETWEEN 1 AND 4000 THEN
    RAISE EXCEPTION 'Write a message (1 to 4000 characters).' USING ERRCODE = '22023';
  END IF;
  IF (SELECT count(*) FROM public.eb3_messages m
       WHERE m.job_id = p_job_id AND m.sender = 'client'
         AND m.created_at > now() - interval '1 hour') >= 30 THEN
    RAISE EXCEPTION 'Too many messages. Please wait a little.' USING ERRCODE = '22023';
  END IF;

  INSERT INTO public.eb3_messages (job_id, sender, body)
  VALUES (p_job_id, 'client', v_body)
  RETURNING id INTO v_id;
  RETURN v_id;
END;
$$;
REVOKE ALL ON FUNCTION public.portal_send_job_message(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.portal_send_job_message(uuid, text) TO authenticated;

CREATE FUNCTION public.portal_mark_job_messages_read(p_job_id uuid)
RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_count integer;
BEGIN
  PERFORM 1
     FROM public.jobs j
     JOIN public.clients c ON c.id = j.client_id
    WHERE j.id = p_job_id AND c.user_id = auth.uid();
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Unknown service.' USING ERRCODE = '42501';
  END IF;
  UPDATE public.eb3_messages m
     SET client_read_at = now()
   WHERE m.job_id = p_job_id AND m.sender = 'staff' AND m.client_read_at IS NULL;
  GET DIAGNOSTICS v_count = ROW_COUNT;
  RETURN v_count;
END;
$$;
REVOKE ALL ON FUNCTION public.portal_mark_job_messages_read(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.portal_mark_job_messages_read(uuid) TO authenticated;

COMMIT;
