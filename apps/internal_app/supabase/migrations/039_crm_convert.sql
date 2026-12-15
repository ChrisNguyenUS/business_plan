-- 039_crm_convert.sql
--
-- Manna CRM, phase 4. Spec §4.2 + docs/superpowers/specs/crm-L4.md §B.
--
-- Sales cannot read or write clients / eb3_cases, so "Đã ký" goes through this
-- one definer function: it checks is_crm_user() first, locks the prospect
-- row, and either returns the earlier result (double click, retry) or creates
-- client + EB-3 case + a timeline note and marks the prospect signed, all in
-- the caller's transaction. Dependents are NOT created (eb3_dependents needs
-- full names); their count and ages go into the note.
--
-- Re-convert after an admin unsign: the old client keeps source_prospect_id, so
-- the function reuses that client (and its newest EB-3 case) instead of
-- inserting a second client, which the unique index would reject.

BEGIN;

CREATE FUNCTION public.crm_convert_prospect(p_prospect_id uuid, p_first_name text, p_last_name text, p_dob date, p_path text)
RETURNS jsonb
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_row      public.crm_prospects;
  v_client   uuid;
  v_case     uuid;
  v_reused   boolean := false;
  v_new_case boolean := false;
  v_kids     text;
  v_total    int;
BEGIN
  IF NOT public.is_crm_user() THEN
    RAISE EXCEPTION 'not_allowed' USING ERRCODE = '42501';
  END IF;
  IF p_path IS NULL OR p_path NOT IN ('vn_consular', 'us_aos')
     OR char_length(btrim(COALESCE(p_first_name, ''))) NOT BETWEEN 1 AND 100
     OR char_length(btrim(COALESCE(p_last_name, ''))) NOT BETWEEN 1 AND 100
     OR p_dob IS NULL OR p_dob < DATE '1900-01-01' OR p_dob >= current_date THEN
    RAISE EXCEPTION 'bad_input' USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_row FROM public.crm_prospects WHERE id = p_prospect_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'not_found' USING ERRCODE = 'P0002';
  END IF;
  IF v_row.converted_client_id IS NOT NULL THEN
    RETURN jsonb_build_object('client_id', v_row.converted_client_id, 'eb3_case_id', v_row.converted_eb3_case_id, 'already', true);
  END IF;
  IF v_row.stage = 'lost' THEN
    RAISE EXCEPTION 'prospect_lost' USING ERRCODE = 'P0001';
  END IF;

  -- Earlier conversion that an admin unsigned: reuse its client.
  SELECT id INTO v_client FROM public.clients WHERE source_prospect_id = p_prospect_id;
  IF FOUND THEN
    v_reused := true;
    SELECT id INTO v_case FROM public.eb3_cases WHERE client_id = v_client ORDER BY created_at DESC LIMIT 1;
  ELSE
    INSERT INTO public.clients (first_name, last_name, date_of_birth, phone, email, address, source_prospect_id)
    VALUES (
      btrim(p_first_name),
      btrim(p_last_name),
      p_dob,
      v_row.phone,
      v_row.email,
      CASE WHEN v_row.city IS NULL AND v_row.state_region IS NULL THEN NULL
           ELSE jsonb_strip_nulls(jsonb_build_object('city', v_row.city, 'state', v_row.state_region)) END,
      v_row.id
    )
    RETURNING id INTO v_client;
  END IF;

  IF v_case IS NULL THEN
    INSERT INTO public.eb3_cases (client_id, stage, path)
    VALUES (v_client, 'screening', p_path)
    RETURNING id INTO v_case;
    v_new_case := true;
  END IF;

  IF v_new_case THEN
    v_total := 1 + (CASE WHEN v_row.has_spouse THEN 1 ELSE 0 END) + cardinality(v_row.children_ages);
    v_kids := CASE WHEN cardinality(v_row.children_ages) = 0 THEN 'không'
                   ELSE array_to_string(v_row.children_ages, ', ') || ' tuổi' END;
    INSERT INTO public.eb3_events (eb3_case_id, kind, body)
    VALUES (v_case, 'note', format('Từ CRM: %s người nộp (vợ/chồng: %s; con: %s). Nguồn: %s.',
                                   v_total,
                                   CASE WHEN v_row.has_spouse THEN 'có' ELSE 'không' END,
                                   v_kids,
                                   COALESCE(v_row.source, 'không rõ')));
  END IF;

  PERFORM set_config('crm.converting', 'on', true);
  UPDATE public.crm_prospects
     SET stage = 'signed', converted_client_id = v_client, converted_eb3_case_id = v_case
   WHERE id = v_row.id;
  PERFORM set_config('crm.converting', 'off', true);

  RETURN jsonb_build_object('client_id', v_client, 'eb3_case_id', v_case, 'already', v_reused);
END;
$$;

REVOKE EXECUTE ON FUNCTION public.crm_convert_prospect(uuid, text, text, date, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.crm_convert_prospect(uuid, text, text, date, text) TO authenticated;

COMMIT;
