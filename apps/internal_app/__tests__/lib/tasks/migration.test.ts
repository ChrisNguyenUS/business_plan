import { readFileSync } from 'node:fs'
import { join } from 'node:path'

const sql = readFileSync(join(__dirname, '../../../supabase/migrations/024_tasks_notes.sql'), 'utf8')
const policies = sql.match(/CREATE POLICY[\s\S]*?;/g) ?? []
const fn = /CREATE FUNCTION public\.notify_due_tasks\(\)[\s\S]*?\$\$;/.exec(sql)?.[0] ?? ''

describe('migration 024', () => {
  it('takes every default right back before granting', () => {
    expect(sql).toMatch(/REVOKE ALL ON TABLE public\.tasks, public\.record_notes FROM anon, PUBLIC, authenticated;/)
    expect(sql).not.toMatch(/GRANT ALL/i)
    expect(sql).not.toMatch(/TRUNCATE/i)
  })

  it('lets only title, due date and done be edited on a task, and never a note', () => {
    expect(sql).toMatch(/GRANT UPDATE \(title, due_on, done_at\) ON TABLE public\.tasks TO authenticated;/)
    expect(sql).not.toMatch(/GRANT[^;]*UPDATE[^;]*public\.record_notes/)
    expect(policies.some((p) => /ON public\.record_notes\s+FOR UPDATE/.test(p))).toBe(false)
  })

  it('links a task to at most one record and a note to exactly one', () => {
    expect(sql).toMatch(/CONSTRAINT tasks_one_record CHECK \(num_nonnulls\(case_id, client_id, eb3_case_id\) <= 1\)/)
    expect(sql).toMatch(/CONSTRAINT record_notes_one_record CHECK \(num_nonnulls\(case_id, client_id\) = 1\)/)
  })

  it('keeps tasks to their owner and notes to staff, deletes to admins', () => {
    const taskPolicies = policies.filter((p) => /ON public\.tasks/.test(p))
    expect(taskPolicies).toHaveLength(4)
    for (const p of taskPolicies) {
      expect(p).toMatch(/TO authenticated/)
      expect(p).toMatch(/public\.is_staff_or_admin\(\)/)
      expect(p).toMatch(/owner_id = \(SELECT auth\.uid\(\)\)/)
    }
    const notePolicies = policies.filter((p) => /ON public\.record_notes/.test(p))
    expect(notePolicies).toHaveLength(3)
    for (const p of notePolicies) expect(p).toMatch(/public\.is_staff_or_admin\(\)/)
    expect(notePolicies.find((p) => /FOR DELETE/.test(p))).toMatch(/public\.is_admin\(\)/)
    expect(notePolicies.find((p) => /FOR INSERT/.test(p))).toMatch(/author_id = \(SELECT auth\.uid\(\)\)/)
  })

  it('reminds only the caller, only open tasks due by today in Texas, once per due date', () => {
    expect(fn).toMatch(/SECURITY DEFINER/)
    expect(fn).toMatch(/SET search_path = ''/)
    expect(fn).toMatch(/IF NOT \(SELECT public\.is_staff_or_admin\(\)\) THEN\s+RETURN 0;/)
    expect(fn).toMatch(/AT TIME ZONE 'America\/Chicago'/)
    expect(fn).toMatch(/t\.owner_id = \(SELECT auth\.uid\(\)\)/)
    expect(fn).toMatch(/t\.done_at IS NULL/)
    expect(fn).toMatch(/t\.due_on <= today/)
    expect(fn).toMatch(/t\.notified_on IS NULL OR t\.notified_on < t\.due_on/)
    expect(fn).toMatch(/'task_due'/)
    expect(sql).toMatch(/REVOKE ALL ON FUNCTION public\.notify_due_tasks\(\) FROM PUBLIC, anon;/)
    expect(sql).toMatch(/GRANT EXECUTE ON FUNCTION public\.notify_due_tasks\(\) TO authenticated;/)
  })
})
