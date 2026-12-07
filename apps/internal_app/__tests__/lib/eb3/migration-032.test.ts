// apps/internal_app/__tests__/lib/eb3/migration-032.test.ts
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

const sql = readFileSync(join(__dirname, '../../../supabase/migrations/032_job_messages.sql'), 'utf8')

function fnBody(name: string): string {
  const m = new RegExp(`CREATE (?:OR REPLACE )?FUNCTION public\\.${name}\\([\\s\\S]*?\\$\\$([\\s\\S]*?)\\$\\$;`).exec(sql)
  if (!m) throw new Error(`function ${name} not found`)
  return m[1]
}

const RPCS: [string, string][] = [
  ['portal_my_job_messages', 'uuid, timestamptz'],
  ['portal_send_job_message', 'uuid, text'],
  ['portal_mark_job_messages_read', 'uuid'],
  ['portal_unread_job_messages', ''],
]

describe('migration 032 job messages', () => {
  it('is one transaction', () => {
    expect(sql.trimStart().startsWith('-- 032_job_messages.sql')).toBe(true)
    expect(sql).toContain('BEGIN;')
    expect(sql.trimEnd().endsWith('COMMIT;')).toBe(true)
  })

  it('adds job_id and makes every message belong to exactly one thread', () => {
    expect(sql).toContain('ADD COLUMN job_id uuid REFERENCES public.jobs(id) ON DELETE CASCADE')
    expect(sql).toContain('ALTER COLUMN eb3_case_id DROP NOT NULL')
    expect(sql).toContain('ADD CONSTRAINT eb3_messages_one_thread CHECK (num_nonnulls(eb3_case_id, job_id) = 1)')
    expect(sql).toContain('CREATE INDEX eb3_messages_job_created_idx ON public.eb3_messages (job_id, created_at DESC) WHERE job_id IS NOT NULL;')
    expect(sql).toContain("CREATE INDEX eb3_messages_unread_client_job_idx ON public.eb3_messages (job_id) WHERE job_id IS NOT NULL AND sender = 'client' AND staff_read_at IS NULL;")
  })

  it('keeps job_id immutable in the touch trigger and keeps the trigger function private', () => {
    const body = fnBody('eb3_messages_touch')
    expect(body).toContain('OR NEW.eb3_case_id IS DISTINCT FROM OLD.eb3_case_id')
    expect(body).toContain('OR NEW.job_id IS DISTINCT FROM OLD.job_id')
    expect(body).toContain('NEW.author_id := auth.uid();')
    expect(sql).toContain('REVOKE EXECUTE ON FUNCTION public.eb3_messages_touch() FROM PUBLIC, anon, authenticated;')
  })

  it.each(RPCS)('hardens %s and checks the job owner', (name, args) => {
    expect(sql).toMatch(new RegExp(`CREATE FUNCTION public\\.${name}\\([^)]*\\)[\\s\\S]*?SECURITY DEFINER SET search_path = ''`))
    expect(sql).toContain(`REVOKE ALL ON FUNCTION public.${name}(${args}) FROM PUBLIC, anon;`)
    expect(sql).toContain(`GRANT EXECUTE ON FUNCTION public.${name}(${args}) TO authenticated;`)
    expect(fnBody(name)).toMatch(/FROM public\.jobs j\s+JOIN public\.clients c ON c\.id = j\.client_id/)
    expect(fnBody(name)).toContain('c.user_id = auth.uid()')
  })

  it('refuses unknown jobs, validates the body and limits the rate', () => {
    for (const name of ['portal_my_job_messages', 'portal_send_job_message', 'portal_mark_job_messages_read']) {
      expect(fnBody(name)).toContain("RAISE EXCEPTION 'Unknown service.' USING ERRCODE = '42501';")
    }
    const send = fnBody('portal_send_job_message')
    expect(send).toContain('char_length(v_body) NOT BETWEEN 1 AND 4000')
    expect(send).toContain(">= 30 THEN")
    expect(send).toContain("RAISE EXCEPTION 'Too many messages. Please wait a little.' USING ERRCODE = '22023';")
    expect(send).toContain("INSERT INTO public.eb3_messages (job_id, sender, body)")
    expect(send).not.toContain('status')
  })

  it('never returns staff-only columns', () => {
    for (const [name] of RPCS) {
      const body = fnBody(name)
      expect(body).not.toContain('email_status')
      expect(body).not.toContain('email_error')
      expect(body).not.toMatch(/'author_id'/)
      expect(body).not.toMatch(/\bfee\b|\bnotes\b|internal_note|deadline/)
    }
  })

  it('makes the staff policies admin-only for job rows and keeps EB-3 staff access', () => {
    const cond = 'job_id IS NULL OR (SELECT public.is_admin())'
    for (const op of ['read', 'insert', 'update']) {
      expect(sql).toContain(`DROP POLICY "eb3_messages staff ${op}" ON public.eb3_messages;`)
      expect(sql).toContain(`CREATE POLICY "eb3_messages staff ${op}" ON public.eb3_messages`)
    }
    expect(sql.split(cond).length - 1).toBe(4)
    expect(sql).toMatch(/WITH CHECK \(\(SELECT public\.is_staff_or_admin\(\)\) AND sender = 'staff' AND \(job_id IS NULL OR \(SELECT public\.is_admin\(\)\)\)\)/)
    expect((sql.match(/CREATE POLICY/g) ?? []).length).toBe(3)
  })

  it('leaves the EB-3 functions and table grants alone', () => {
    for (const name of ['portal_my_messages', 'portal_unread_messages', 'portal_send_message', 'portal_mark_messages_read', 'portal_my_activity']) {
      expect(sql).not.toMatch(new RegExp(`FUNCTION public\\.${name}\\(`))
    }
    expect(sql).not.toMatch(/GRANT [A-Z, ]+ ON TABLE/)
    expect(sql).not.toContain('CREATE TABLE')
  })
})
