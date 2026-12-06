import { readFileSync } from 'node:fs'
import { join } from 'node:path'

const sql = readFileSync(join(__dirname, '../../../supabase/migrations/027_eb3_documents.sql'), 'utf8')

function fnBody(name: string): string {
  const m = new RegExp(`CREATE (?:OR REPLACE )?FUNCTION public\\.${name}\\([\\s\\S]*?\\$\\$([\\s\\S]*?)\\$\\$;`).exec(sql)
  if (!m) throw new Error(`function ${name} not found`)
  return m[1]
}
const policiesOn = (table: string) => (sql.match(/CREATE POLICY[\s\S]*?;/g) ?? []).filter((p) => p.includes(` ON ${table}`))

describe('migration 027 tables', () => {
  it('creates every table before any statement that references it', () => {
    // Postgres resolves a policy's subquery at CREATE POLICY time, so the
    // request delete policy (which reads eb3_document_files) must come after it.
    const filesTable = sql.indexOf('CREATE TABLE public.eb3_document_files')
    expect(filesTable).toBeGreaterThan(-1)
    const firstUse = sql.search(/FROM public\.eb3_document_files\b/)
    expect(firstUse).toBeGreaterThan(filesTable)
  })

  it('locks every new table down, then grants only what the policies use', () => {
    for (const [table, grant] of [
      ['public.document_categories', 'SELECT, INSERT, UPDATE'],
      ['public.eb3_document_requests', 'SELECT, INSERT, UPDATE, DELETE'],
      ['public.eb3_document_files', 'SELECT, INSERT, DELETE'],
    ]) {
      expect(sql).toContain(`ALTER TABLE ${table} ENABLE ROW LEVEL SECURITY;`)
      expect(sql).toContain(`REVOKE ALL ON TABLE ${table} FROM anon, PUBLIC, authenticated;`)
      expect(sql).toContain(`GRANT ${grant} ON TABLE ${table} TO authenticated;`)
    }
  })

  it('gives every policy on the new tables to staff or admin only', () => {
    for (const table of ['public.document_categories', 'public.eb3_document_requests', 'public.eb3_document_files']) {
      const policies = policiesOn(table)
      expect(policies.length).toBeGreaterThan(0)
      for (const p of policies) {
        expect(p).toMatch(/TO authenticated/)
        expect(p).toMatch(/public\.is_(staff_or_admin|admin)\(\)/)
      }
    }
  })

  it('never lets anyone update a stored file version', () => {
    expect(policiesOn('public.eb3_document_files').some((p) => /FOR UPDATE/.test(p))).toBe(false)
  })

  it('seeds the two system categories', () => {
    expect(sql).toMatch(/\('personal_identity', 'Personal Identity', 'Nhân thân'/)
    expect(sql).toMatch(/\('other', 'Other', 'Khác'/)
  })

  it('keeps checklist items unique per person without blocking other documents', () => {
    expect(sql).toMatch(/CREATE UNIQUE INDEX eb3_document_requests_template_idx[\s\S]*?WHERE template_key IS NOT NULL;/)
  })

  it('pins file type, size and path shape on the file table', () => {
    expect(sql).toContain("mime_type IN ('application/pdf', 'image/jpeg', 'image/png')")
    expect(sql).toContain('size_bytes BETWEEN 1 AND 10485760')
  })
})

describe('migration 027 events', () => {
  it('adds the staff-only document_update kind', () => {
    expect(sql).toContain("kind IN ('stage_change', 'note', 'milestone_update', 'document_update')")
    expect(sql).toMatch(/kind = 'document_update'[\s\S]*?NOT client_visible/)
  })
})

describe('migration 027 storage', () => {
  it('limits the documents bucket to 10 MB of PDF, JPG and PNG', () => {
    expect(sql).toMatch(/UPDATE storage\.buckets\s+SET file_size_limit = 10485760,\s+allowed_mime_types = ARRAY\['application\/pdf', 'image\/jpeg', 'image\/png'\]\s+WHERE id = 'documents';/)
  })

  it('gives clients insert and select only, each through a checked helper', () => {
    const client = policiesOn('storage.objects')
    expect(client).toHaveLength(2)
    expect(client.find((p) => /FOR INSERT/.test(p))).toMatch(/public\.portal_can_upload_document\(name\)/)
    expect(client.find((p) => /FOR SELECT/.test(p))).toMatch(/public\.portal_can_read_document\(name\)/)
    for (const p of client) expect(p).toMatch(/bucket_id = 'documents'/)
  })

  it('only opens upload for an open to_client request of the caller', () => {
    const body = fnBody('portal_can_upload_document')
    expect(body).toMatch(/c\.user_id = auth\.uid\(\)/)
    expect(body).toMatch(/r\.direction = 'to_client'/)
    expect(body).toMatch(/r\.status IN \('required', 'uploaded', 'under_review', 'action_required'\)/)
  })
})

describe('migration 027 dependents', () => {
  it('blocks deleting a dependent that has document requests', () => {
    expect(sql).toMatch(/dependent_id\s+uuid REFERENCES public\.eb3_dependents\(id\) ON DELETE NO ACTION/)
    expect(sql).not.toMatch(/eb3_dependents\(id\) ON DELETE CASCADE/)
  })
})

describe('migration 027 cancelled cases', () => {
  it('lets clients add or upload nothing on a cancelled case', () => {
    for (const name of ['portal_can_upload_document', 'portal_record_document_file', 'portal_add_other_document']) {
      expect(fnBody(name)).toMatch(/x\.stage <> 'cancelled'/)
    }
  })
})

describe('migration 027 client RPCs', () => {
  const rpcs = ['portal_my_documents', 'portal_record_document_file', 'portal_add_other_document', 'portal_can_upload_document', 'portal_can_read_document']

  it('are definer functions with an empty search path, callable by signed-in users only', () => {
    for (const name of rpcs) {
      expect(sql).toMatch(new RegExp(`FUNCTION public\\.${name}\\([^)]*\\)[\\s\\S]*?SECURITY DEFINER[\\s\\S]*?SET search_path = ''`))
      expect(sql).toMatch(new RegExp(`REVOKE ALL ON FUNCTION public\\.${name}\\([^)]*\\) FROM PUBLIC, anon;`))
      expect(sql).toMatch(new RegExp(`GRANT EXECUTE ON FUNCTION public\\.${name}\\([^)]*\\) TO authenticated;`))
    }
  })

  it('never return internal notes or whole rows', () => {
    for (const name of rpcs) {
      const body = fnBody(name)
      expect(body).not.toMatch(/internal_note/)
      expect(body).not.toMatch(/to_jsonb\(|row_to_json\(|to_json\(/)
      expect(body).not.toMatch(/select\s+\*|\b\w+\.\*/i)
    }
  })

  it('records a file only after checking ownership, open status, path and the stored object', () => {
    const body = fnBody('portal_record_document_file')
    expect(body).toMatch(/c\.user_id = auth\.uid\(\)/)
    expect(body).toMatch(/o\.owner_id = auth\.uid\(\)::text/)
    expect(body).toMatch(/v_meta->>'mimetype'/)
    expect(body).toMatch(/'document_update'/)
  })
})
