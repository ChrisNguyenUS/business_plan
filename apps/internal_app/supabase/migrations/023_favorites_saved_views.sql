-- 023_favorites_saved_views.sql
--
-- Part 3a of the internal app redesign (spec 2026-12-03-internal-app-favorites-saved-views-design.md):
--   saved_views : named list filters, shared with the whole team (jobs views: admins only)
--   favorites   : per-user pins to a record (client / eb3 / case / job / lead) or a saved view
--
-- favorites.record_id has no FK on purpose: one column points at five tables.
-- A pin to a missing or hidden record is just not shown (src/lib/views/db.ts).
-- Supabase default privileges give `authenticated` ALL on new tables (the one
-- that ignores RLS included), and N400 end-users are `authenticated` too, so
-- every right is revoked first and only what the policies use is granted back.

BEGIN;

CREATE TABLE public.saved_views (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  page text NOT NULL CONSTRAINT saved_views_page_known CHECK (page IN ('cases', 'clients', 'eb3', 'jobs', 'leads')),
  name text NOT NULL CONSTRAINT saved_views_name_length CHECK (char_length(btrim(name)) BETWEEN 1 AND 60),
  query text NOT NULL DEFAULT '' CONSTRAINT saved_views_query_length CHECK (char_length(query) <= 500),
  created_by uuid NOT NULL DEFAULT auth.uid() REFERENCES public.profiles(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  -- One view per filter set: the menu finds the current view by its filters,
  -- so a second view with the same filters could never be opened as current
  -- (and so never renamed, deleted or pinned).
  CONSTRAINT saved_views_filters_once UNIQUE (page, query)
);
-- saved_views_filters_once (page, query) also serves lookups by page.
CREATE INDEX saved_views_created_by_idx ON public.saved_views (created_by);

CREATE TABLE public.favorites (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT auth.uid() REFERENCES public.profiles(id) ON DELETE CASCADE,
  kind text NOT NULL CONSTRAINT favorites_kind_known CHECK (kind IN ('client', 'eb3', 'case', 'job', 'lead', 'view')),
  record_id uuid,
  view_id uuid REFERENCES public.saved_views(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT favorites_one_target CHECK ((kind = 'view') = (view_id IS NOT NULL) AND (kind = 'view') = (record_id IS NULL)),
  CONSTRAINT favorites_record_once UNIQUE (user_id, kind, record_id),
  CONSTRAINT favorites_view_once UNIQUE (user_id, view_id)
);
-- user_id lookups use favorites_record_once (it leads with user_id); view_id needs its own for the cascade.
CREATE INDEX favorites_view_id_idx ON public.favorites (view_id);

ALTER TABLE public.saved_views ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.favorites ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.saved_views, public.favorites FROM anon, PUBLIC, authenticated;
GRANT SELECT, INSERT, DELETE ON TABLE public.saved_views, public.favorites TO authenticated;
GRANT UPDATE (name) ON TABLE public.saved_views TO authenticated;

CREATE POLICY "saved_views staff read" ON public.saved_views
  FOR SELECT TO authenticated
  USING ((SELECT public.is_staff_or_admin()) AND (page <> 'jobs' OR (SELECT public.is_admin())));
CREATE POLICY "saved_views staff insert" ON public.saved_views
  FOR INSERT TO authenticated
  WITH CHECK ((SELECT public.is_staff_or_admin()) AND (page <> 'jobs' OR (SELECT public.is_admin()))
    AND created_by = (SELECT auth.uid()));
CREATE POLICY "saved_views owner update" ON public.saved_views
  FOR UPDATE TO authenticated
  USING ((SELECT public.is_staff_or_admin()) AND (page <> 'jobs' OR (SELECT public.is_admin()))
    AND (created_by = (SELECT auth.uid()) OR (SELECT public.is_admin())))
  WITH CHECK ((SELECT public.is_staff_or_admin()) AND (page <> 'jobs' OR (SELECT public.is_admin()))
    AND (created_by = (SELECT auth.uid()) OR (SELECT public.is_admin())));
CREATE POLICY "saved_views owner delete" ON public.saved_views
  FOR DELETE TO authenticated
  USING ((SELECT public.is_staff_or_admin()) AND (page <> 'jobs' OR (SELECT public.is_admin()))
    AND (created_by = (SELECT auth.uid()) OR (SELECT public.is_admin())));

CREATE POLICY "favorites own read" ON public.favorites
  FOR SELECT TO authenticated
  USING ((SELECT public.is_staff_or_admin()) AND user_id = (SELECT auth.uid()));
CREATE POLICY "favorites own insert" ON public.favorites
  FOR INSERT TO authenticated
  WITH CHECK ((SELECT public.is_staff_or_admin()) AND user_id = (SELECT auth.uid()));
CREATE POLICY "favorites own delete" ON public.favorites
  FOR DELETE TO authenticated
  USING ((SELECT public.is_staff_or_admin()) AND user_id = (SELECT auth.uid()));

COMMIT;
