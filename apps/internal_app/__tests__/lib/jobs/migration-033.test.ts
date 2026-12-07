// apps/internal_app/__tests__/lib/jobs/migration-033.test.ts
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

const sql = readFileSync(join(__dirname, '../../../supabase/migrations/033_job_documents.sql'), 'utf8')

function fnBody(name: string): string {
  const m = new RegExp(`CREATE (?:OR REPLACE )?FUNCTION public\\.${name}\\([\\s\\S]*?\\$\\$([\\s\\S]*?)\\$\\$;`).exec(sql)
  if (!m) throw new Error(`function ${name} not found`)
  return m[1]
}

const RPCS: [string, string][] = [
  ['portal_my_job_documents', 'uuid'],
  ['portal_record_job_document_file', 'uuid, text, text, text, integer, text'],
  ['portal_add_other_job_document', 'uuid, text'],
  ['portal_job_document_counts', ''],
  ['portal_can_upload_job_document', 'text'],
  ['portal_can_read_job_document', 'text'],
]

describe('migration 033 job documents', () => {
  it('is one transaction', () => {
    expect(sql.trimStart().startsWith('-- 033_job_documents.sql')).toBe(true)
    expect(sql).toContain('BEGIN;')
    expect(sql.trimEnd().endsWith('COMMIT;')).toBe(true)
  })

  it('creates the request table with its rules', () => {
    expect(sql).toContain('CREATE TABLE public.job_document_requests (')
    expect(sql).toContain('job_id            uuid NOT NULL REFERENCES public.jobs(id) ON DELETE CASCADE')
    expect(sql).toContain("CHECK (direction IN ('to_client', 'from_manna'))")
    expect(sql).toContain("CHECK (status IN ('required', 'uploaded', 'under_review', 'approved', 'action_required', 'not_applicable'))")
    expect(sql).toContain("CONSTRAINT job_document_requests_manna_shape CHECK (direction = 'to_client' OR source = 'staff')")
    expect(sql).toContain("CREATE INDEX job_document_requests_new_idx ON public.job_document_requests (job_id) WHERE status = 'uploaded';")
  })

  it('keeps job, direction and source fixed and moves client_updated_at only on client-visible fields', () => {
    const body = fnBody('job_document_requests_touch')
    expect(body).toContain('NEW.job_id IS DISTINCT FROM OLD.job_id')
    expect(body).toContain('NEW.direction IS DISTINCT FROM OLD.direction')
    expect(body).toContain('NEW.source IS DISTINCT FROM OLD.source')
    expect(body).toContain("USING ERRCODE = '23514'")
    expect(body).not.toContain('internal_note')
    expect(sql).toContain('REVOKE EXECUTE ON FUNCTION public.job_document_requests_touch() FROM PUBLIC, anon, authenticated;')
  })

  it('stores files only under their own job and request folder, never updated', () => {
    expect(sql).toContain("CHECK (storage_path ~ '^jobs/[0-9a-f-]{36}/[0-9a-f-]{36}/[0-9a-f-]{36}\\.(pdf|jpg|png)$')")
    expect(fnBody('job_document_files_check')).toContain("NEW.storage_path NOT LIKE 'jobs/' || v_job || '/' || NEW.request_id || '/%'")
    expect(sql).toContain('REVOKE EXECUTE ON FUNCTION public.job_document_files_check() FROM PUBLIC, anon, authenticated;')
    expect(sql).toContain('GRANT SELECT, INSERT, DELETE ON TABLE public.job_document_files TO authenticated;')
  })

  it('locks both tables to admins', () => {
    for (const table of ['job_document_requests', 'job_document_files']) {
      expect(sql).toContain(`ALTER TABLE public.${table} ENABLE ROW LEVEL SECURITY;`)
      expect(sql).toContain(`REVOKE ALL ON TABLE public.${table} FROM anon, PUBLIC, authenticated;`)
    }
    const policies = sql.match(/CREATE POLICY "job_document_[^"]+" ON public\.job_document_\w+[\s\S]*?;/g) ?? []
    expect(policies).toHaveLength(7)
    for (const p of policies) {
      expect(p).toContain('(SELECT public.is_admin())')
      expect(p).not.toContain('is_staff_or_admin')
    }
  })

  it('keeps jobs/ objects admin-only in the staff storage policies and leaves eb3/ to staff', () => {
    for (const name of ['documents bucket staff read', 'documents bucket staff upload', 'documents bucket staff update']) {
      expect(sql).toContain(`DROP POLICY "${name}" ON storage.objects;`)
      const policy = new RegExp(`CREATE POLICY "${name}" ON storage\\.objects[\\s\\S]*?;`).exec(sql)?.[0] ?? ''
      expect(policy).toContain('(SELECT public.is_staff_or_admin())')
      const gate = "(name NOT LIKE 'jobs/%' OR (SELECT public.is_admin()))"
      expect(policy).toContain(gate)
      if (name.endsWith('update')) expect(policy.split(gate).length).toBe(3)
    }
    expect(sql).not.toContain('documents bucket admin remove')
    expect(sql).not.toMatch(/DROP POLICY "documents bucket client (upload|read)"/)
    expect(sql).toContain('WITH CHECK (bucket_id = \'documents\' AND public.portal_can_upload_job_document(name))')
    expect(sql).toContain('USING (bucket_id = \'documents\' AND public.portal_can_read_job_document(name))')
  })

  it('hardens every client function', () => {
    for (const [name, args] of RPCS) {
      expect(sql).toMatch(new RegExp(`CREATE FUNCTION public\\.${name}\\([^)]*\\)\\s*RETURNS \\w+\\s*LANGUAGE \\w+(?: STABLE)? SECURITY DEFINER SET search_path = ''`))
      expect(sql).toContain(`REVOKE ALL ON FUNCTION public.${name}(${args}) FROM PUBLIC, anon;`)
      expect(sql).toContain(`GRANT EXECUTE ON FUNCTION public.${name}(${args}) TO authenticated;`)
      expect(fnBody(name)).toContain('c.user_id = auth.uid()')
    }
  })

  it('never returns staff-only fields to the client', () => {
    for (const name of ['portal_my_job_documents', 'portal_job_document_counts']) {
      const body = fnBody(name)
      for (const secret of ['internal_note', 'created_by', 'uploaded_by\'', 'notes', 'fee']) expect(body).not.toContain(secret)
    }
    const read = fnBody('portal_my_job_documents')
    expect(read).toContain("RAISE EXCEPTION 'Unknown service.' USING ERRCODE = '42501';")
    expect(read).toContain("r.direction = 'to_client' OR EXISTS (SELECT 1 FROM public.job_document_files f WHERE f.request_id = r.id)")
    expect(read).toContain("ORDER BY (r.direction = 'from_manna'), r.created_at")
    expect(read).toContain("'updated_at', r.client_updated_at")
  })

  it('records a client file only for an open request, in the right folder, after the object exists', () => {
    const body = fnBody('portal_record_job_document_file')
    expect(body).toContain("r.direction = 'to_client'")
    expect(body).toContain("r.status IN ('required', 'uploaded', 'under_review', 'action_required')")
    expect(body).toContain('FOR UPDATE OF r')
    expect(body).toContain("RAISE EXCEPTION 'This document is not open for upload.' USING ERRCODE = '42501';")
    expect(body).toContain("RAISE EXCEPTION 'Wrong file path.' USING ERRCODE = '22023';")
    expect(body).toContain('o.owner_id = auth.uid()::text')
    expect(body).toContain("RAISE EXCEPTION 'The file was not uploaded.' USING ERRCODE = '22023';")
    expect(body).toContain("UPDATE public.job_document_requests SET status = 'uploaded' WHERE id = p_request_id;")
  })

  it('caps client-added documents at 50 per service', () => {
    const body = fnBody('portal_add_other_job_document')
    expect(body).toContain('>= 50')
    expect(body).toContain('FOR UPDATE OF j')
    expect(body).toContain("RAISE EXCEPTION 'Too many added documents on this service.' USING ERRCODE = '22023';")
    expect(body).toContain("'to_client', 'client'")
  })

  it('counts due documents per job', () => {
    expect(fnBody('portal_job_document_counts')).toContain("r.status IN ('required', 'action_required')")
  })
})
