-- 045_crm_children_and_edits.sql
--
-- Manna CRM, prospect detail "hybrid editing":
--
--   crm_prospects.children   jsonb list of the children filed with the applicant:
--                            [{ "name": text|null, "dob": "YYYY-MM-DD"|null, "age": int|null }]
--                            dob is preferred (age-out checks); age only when dob
--                            is unknown (shown as "nhập tay" in the app).
--   crm_prospect_edits       one row per saved change of the hand-entered
--                            customer fields: [{ field, from, to }], who, when.
--
-- children_ages (038) stays, kept in step by crm_sync_children, so every older
-- reader (list, AI assistant, convert dialog) keeps working:
--   * children written      → children_ages = ages derived from it (dob → full
--                             years on the Chicago date, else age)
--   * only children_ages written (create form, AI) → children rebuilt as
--                             age-only entries
-- Notes, owner and stage are not in crm_prospect_edits: they already have their
-- own history (041 crm_note_revisions, 042 crm_owner_events, 038 crm_stage_events).
--
-- New table: REVOKE ALL FROM PUBLIC, anon, authenticated, then grant what is listed.

BEGIN;

-- ── children ─────────────────────────────────────────────────────────────
ALTER TABLE public.crm_prospects
  ADD COLUMN children jsonb NOT NULL DEFAULT '[]'::jsonb
    CHECK (jsonb_typeof(children) = 'array' AND jsonb_array_length(children) <= 15);

-- Backfill before the triggers exist: the ages already stored become age-only entries.
UPDATE public.crm_prospects p
   SET children = (SELECT jsonb_agg(jsonb_build_object('name', NULL, 'dob', NULL, 'age', a) ORDER BY o)
                     FROM unnest(p.children_ages) WITH ORDINALITY AS u(a, o))
 WHERE cardinality(p.children_ages) > 0;

-- INVOKER: only rewrites NEW; validates what the CHECK cannot see.
CREATE FUNCTION public.crm_sync_children()
RETURNS trigger
LANGUAGE plpgsql SET search_path = public AS $$
DECLARE
  v_today date := (now() AT TIME ZONE 'America/Chicago')::date;
  v_child jsonb;
  v_dob   date;
  v_age   int;
  v_ages  smallint[] := '{}';
BEGIN
  -- Ages written alone (older paths): rebuild children from them.
  IF (TG_OP = 'INSERT' AND NEW.children = '[]'::jsonb AND cardinality(NEW.children_ages) > 0)
     OR (TG_OP = 'UPDATE' AND NEW.children IS NOT DISTINCT FROM OLD.children
         AND NEW.children_ages IS DISTINCT FROM OLD.children_ages) THEN
    NEW.children := COALESCE(
      (SELECT jsonb_agg(jsonb_build_object('name', NULL, 'dob', NULL, 'age', a) ORDER BY o)
         FROM unnest(NEW.children_ages) WITH ORDINALITY AS u(a, o)),
      '[]'::jsonb);
    RETURN NEW;
  END IF;

  IF TG_OP = 'UPDATE' AND NEW.children IS NOT DISTINCT FROM OLD.children THEN
    RETURN NEW;
  END IF;

  FOR v_child IN SELECT value FROM jsonb_array_elements(NEW.children) LOOP
    IF jsonb_typeof(v_child) <> 'object'
       OR EXISTS (SELECT 1 FROM jsonb_object_keys(v_child) k WHERE k NOT IN ('name', 'dob', 'age'))
       OR (v_child ? 'name' AND jsonb_typeof(v_child->'name') NOT IN ('string', 'null'))
       OR char_length(COALESCE(v_child->>'name', '')) > 100 THEN
      RAISE EXCEPTION 'crm_children_invalid' USING ERRCODE = 'check_violation';
    END IF;

    IF jsonb_typeof(v_child->'dob') = 'string' THEN
      IF (v_child->>'dob') !~ '^\d{4}-\d{2}-\d{2}$' THEN
        RAISE EXCEPTION 'crm_children_invalid' USING ERRCODE = 'check_violation';
      END IF;
      v_dob := (v_child->>'dob')::date; -- an impossible date (02-30) fails here
      IF v_dob > v_today OR v_dob <= (v_today - interval '61 years')::date THEN
        RAISE EXCEPTION 'crm_children_invalid' USING ERRCODE = 'check_violation';
      END IF;
      v_age := date_part('year', age(v_today, v_dob))::int;
    ELSIF jsonb_typeof(v_child->'age') = 'number'
          AND (v_child->>'age') ~ '^\d{1,2}$'
          AND (v_child->>'age')::int <= 60 THEN
      v_age := (v_child->>'age')::int;
    ELSE
      RAISE EXCEPTION 'crm_children_invalid' USING ERRCODE = 'check_violation';
    END IF;
    v_ages := v_ages || v_age::smallint;
  END LOOP;

  NEW.children_ages := v_ages;
  RETURN NEW;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.crm_sync_children() FROM PUBLIC, anon, authenticated;

CREATE TRIGGER crm_prospects_sync_children
  BEFORE INSERT OR UPDATE OF children, children_ages ON public.crm_prospects
  FOR EACH ROW EXECUTE FUNCTION public.crm_sync_children();

GRANT INSERT (children), UPDATE (children) ON TABLE public.crm_prospects TO authenticated;

-- ── edit history ─────────────────────────────────────────────────────────
CREATE TABLE public.crm_prospect_edits (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  prospect_id  uuid NOT NULL REFERENCES public.crm_prospects(id) ON DELETE CASCADE,
  changes      jsonb NOT NULL CHECK (jsonb_typeof(changes) = 'array'),
  author_id    uuid DEFAULT auth.uid() REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at   timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX crm_prospect_edits_prospect_idx  ON public.crm_prospect_edits (prospect_id, created_at DESC);
CREATE INDEX crm_prospect_edits_author_id_idx ON public.crm_prospect_edits (author_id);

-- Definer: crm_prospect_edits has no INSERT grant for anyone.
-- One UPDATE = one row, so saving several fields of a card is one activity.
CREATE FUNCTION public.crm_log_prospect_edit()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_old jsonb := to_jsonb(OLD);
  v_new jsonb := to_jsonb(NEW);
  v_changes jsonb;
BEGIN
  SELECT jsonb_agg(jsonb_build_object('field', f, 'from', v_old->f, 'to', v_new->f) ORDER BY o)
    INTO v_changes
    FROM unnest(ARRAY[
      'full_name', 'phone', 'email', 'facebook_name', 'facebook_url',
      'source', 'source_detail',
      'birth_year', 'residence', 'city', 'state_region', 'has_spouse', 'children'
    ]) WITH ORDINALITY AS u(f, o)
   WHERE (v_old->f) IS DISTINCT FROM (v_new->f);

  IF v_changes IS NOT NULL THEN
    INSERT INTO public.crm_prospect_edits (prospect_id, changes) VALUES (NEW.id, v_changes);
  END IF;
  RETURN NULL;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.crm_log_prospect_edit() FROM PUBLIC, anon, authenticated;

CREATE TRIGGER crm_prospects_log_edit
  AFTER UPDATE OF full_name, phone, email, facebook_name, facebook_url, source, source_detail,
                  birth_year, residence, city, state_region, has_spouse, children, children_ages
  ON public.crm_prospects
  FOR EACH ROW EXECUTE FUNCTION public.crm_log_prospect_edit();

ALTER TABLE public.crm_prospect_edits ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.crm_prospect_edits FROM PUBLIC, anon, authenticated;
GRANT ALL ON TABLE public.crm_prospect_edits TO service_role;
GRANT SELECT, DELETE ON TABLE public.crm_prospect_edits TO authenticated;

CREATE POLICY "crm_prospect_edits crm read" ON public.crm_prospect_edits
  FOR SELECT TO authenticated USING ((SELECT public.is_crm_user()));
CREATE POLICY "crm_prospect_edits admin delete" ON public.crm_prospect_edits
  FOR DELETE TO authenticated USING ((SELECT public.is_admin()));

COMMIT;
