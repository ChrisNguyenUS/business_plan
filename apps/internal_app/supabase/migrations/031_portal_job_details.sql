-- 031_portal_job_details.sql
-- Client portal slice F1: each job step now carries its explanation (copied from the
-- template) and, for done steps only, the time staff marked it done. Body otherwise
-- identical to 026. Fees, job notes/description/deadline and internal notes stay out.
BEGIN;

CREATE OR REPLACE FUNCTION public.portal_my_services()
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
                          'owner', s.owner, 'status', s.status, 'client_note', s.client_note,
                          'description_en', s.description_en, 'description_vi', s.description_vi,
                          'completed_at', CASE WHEN s.status = 'done' THEN s.completed_at END)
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
               'stage_changed_at', x.stage_changed_at,
               'updated_at', x.updated_at,
               'employer_state', x.employer_state,
               'employer_address', x.employer_address,
               'employer_city', x.employer_city,
               'employer_zip', x.employer_zip,
               'work_location', x.work_location,
               'work_schedule', x.work_schedule,
               'hours_per_week', x.hours_per_week,
               'wage_amount', x.wage_amount,
               'wage_unit', x.wage_unit,
               'soc_code', x.soc_code,
               'job_description', x.job_description,
               'employer_matched_on', x.employer_matched_on,
               'perm_case_number', x.perm_case_number,
               'perm_status', x.perm_status,
               'eta9089_filed_on', x.eta9089_filed_on,
               'perm_filed_on', x.perm_filed_on,
               'perm_approved_on', x.perm_approved_on,
               'perm_expires_on', x.perm_expires_on,
               'i140_receipt', x.i140_receipt,
               'uscis_status', x.uscis_status,
               'i140_filed_on', x.i140_filed_on,
               'i140_approved_on', x.i140_approved_on,
               'i140_notice_on', x.i140_notice_on,
               'i485_receipt', x.i485_receipt,
               'nvc_case_number', x.nvc_case_number,
               'nvc_created_on', x.nvc_created_on,
               'nvc_invoice_id', x.nvc_invoice_id,
               'ds260_status', x.ds260_status,
               'dq_on', x.dq_on,
               'embassy', x.embassy,
               'interview_on', x.interview_on,
               'interview_status', x.interview_status,
               'visa_issued_on', x.visa_issued_on,
               'dependents_count', (SELECT count(*) FROM public.eb3_dependents d WHERE d.eb3_case_id = x.id),
               'milestones', coalesce((
                 SELECT jsonb_agg(jsonb_build_object(
                          'stage', m.stage, 'flag', m.flag, 'completed_on', m.completed_on,
                          'client_note', m.client_note, 'updated_at', m.client_updated_at)
                        ORDER BY m.client_updated_at)
                   FROM public.eb3_milestones m
                  WHERE m.eb3_case_id = x.id
                    AND (m.flag IS NOT NULL OR m.completed_on IS NOT NULL OR m.client_note IS NOT NULL)), '[]'::jsonb),
               'events', coalesce((
                 SELECT jsonb_agg(jsonb_build_object(
                          'kind', e.kind, 'from_stage', e.from_stage, 'to_stage', e.to_stage,
                          'body', e.body, 'created_at', e.created_at)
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
