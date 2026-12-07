import { readFileSync } from 'node:fs'
import { join } from 'node:path'

const sql = readFileSync(join(__dirname, '../../../supabase/migrations/034_document_reminders.sql'), 'utf8')
const STAFF_OR_ADMIN =
  '(eb3_case_id IS NOT NULL AND (SELECT public.is_staff_or_admin())) OR (job_id IS NOT NULL AND (SELECT public.is_admin()))'

describe('migration 034 document reminders', () => {
  it('is one transaction', () => {
    expect(sql.trimStart().startsWith('-- 034_document_reminders.sql')).toBe(true)
    expect(sql).toContain('BEGIN;')
    expect(sql.trimEnd().endsWith('COMMIT;')).toBe(true)
  })

  it('creates the log table with one thread per row and its limits', () => {
    expect(sql).toContain('CREATE TABLE public.document_reminders (')
    expect(sql).toContain('eb3_case_id uuid REFERENCES public.eb3_cases(id) ON DELETE CASCADE')
    expect(sql).toContain('job_id      uuid REFERENCES public.jobs(id) ON DELETE CASCADE')
    expect(sql).toContain('CONSTRAINT document_reminders_one_thread CHECK (num_nonnulls(eb3_case_id, job_id) = 1)')
    expect(sql).toContain("CHECK (language IN ('vi', 'en'))")
    expect(sql).toContain("CHECK (status IN ('sent', 'failed'))")
    expect(sql).toContain('CHECK (char_length(btrim(subject)) BETWEEN 1 AND 200)')
    expect(sql).toContain('CHECK (char_length(btrim(body)) BETWEEN 1 AND 10000)')
    expect(sql).toContain('CHECK (char_length(to_email) BETWEEN 3 AND 320)')
    expect(sql).toContain('CHECK (error IS NULL OR char_length(error) <= 500)')
    expect(sql).toContain("CONSTRAINT document_reminders_error_shape CHECK (status = 'failed' OR error IS NULL)")
    expect(sql).toContain('CREATE INDEX document_reminders_case_idx ON public.document_reminders (eb3_case_id, created_at DESC);')
    expect(sql).toContain('CREATE INDEX document_reminders_job_idx ON public.document_reminders (job_id, created_at DESC);')
    expect(sql).toContain('CREATE INDEX document_reminders_created_by_idx ON public.document_reminders (created_by);')
  })

  it('stamps the author in a locked-down trigger', () => {
    expect(sql).toMatch(/CREATE FUNCTION public\.document_reminders_stamp\(\)[\s\S]*?SET search_path = ''/)
    expect(sql).toContain('NEW.created_by := coalesce(auth.uid(), NEW.created_by);')
    expect(sql).toContain('NEW.created_at := now();')
    expect(sql).toContain('REVOKE EXECUTE ON FUNCTION public.document_reminders_stamp() FROM PUBLIC, anon, authenticated;')
    expect(sql).toContain('BEFORE INSERT ON public.document_reminders')
  })

  it('is append-only: staff for EB-3 rows, admins for job rows, nothing for anyone else', () => {
    expect(sql).toContain('ALTER TABLE public.document_reminders ENABLE ROW LEVEL SECURITY;')
    expect(sql).toContain('REVOKE ALL ON TABLE public.document_reminders FROM anon, PUBLIC, authenticated;')
    expect(sql).toContain('GRANT SELECT, INSERT ON TABLE public.document_reminders TO authenticated;')
    expect(sql).not.toMatch(/GRANT[^;]*(UPDATE|DELETE)[^;]*document_reminders/)
    expect(sql).not.toMatch(/FOR (UPDATE|DELETE|ALL)/)
    expect(sql).toContain(`FOR SELECT TO authenticated USING (${STAFF_OR_ADMIN})`)
    expect(sql).toContain(`FOR INSERT TO authenticated WITH CHECK (${STAFF_OR_ADMIN})`)
    expect(sql).not.toMatch(/TO (anon|public)\b/i)
  })
})
