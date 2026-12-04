import { readFileSync } from 'node:fs'
import { join } from 'node:path'

const sql = readFileSync(join(__dirname, '../../../supabase/migrations/023_favorites_saved_views.sql'), 'utf8')
const policies = sql.match(/CREATE POLICY[\s\S]*?;/g) ?? []

function quotedList(re: RegExp): string[] {
  const match = re.exec(sql)
  if (!match) throw new Error(`not found in 023: ${re}`)
  return match[1].split(',').map((s) => s.trim().replace(/^'|'$/g, ''))
}

describe('migration 023', () => {
  it('knows the five list pages and the six favorite kinds', () => {
    expect(quotedList(/saved_views_page_known CHECK \(page IN \(([^)]*)\)\)/)).toEqual(['cases', 'clients', 'eb3', 'jobs', 'leads'])
    expect(quotedList(/favorites_kind_known CHECK \(kind IN \(([^)]*)\)\)/)).toEqual(['client', 'eb3', 'case', 'job', 'lead', 'view'])
  })

  it('allows one saved view per page and filter set', () => {
    expect(sql).toMatch(/CONSTRAINT saved_views_filters_once UNIQUE \(page, query\)/)
  })

  it('takes every default right back from authenticated before granting', () => {
    expect(sql).toMatch(/REVOKE ALL ON TABLE public\.saved_views, public\.favorites FROM anon, PUBLIC, authenticated;/)
    expect(sql).not.toMatch(/GRANT ALL/i)
    expect(sql).not.toMatch(/TRUNCATE/i)
  })

  it('lets only the view name be edited, and favorites never be edited', () => {
    expect(sql).toMatch(/GRANT UPDATE \(name\) ON TABLE public\.saved_views TO authenticated;/)
    expect(sql).not.toMatch(/GRANT[^;]*UPDATE[^;]*public\.favorites/)
    expect(policies.some((p) => /ON public\.favorites\s+FOR UPDATE/.test(p))).toBe(false)
  })

  it('has seven policies, each for signed-in staff or admins only', () => {
    expect(policies).toHaveLength(7)
    for (const p of policies) {
      expect(p).toMatch(/TO authenticated/)
      expect(p).toMatch(/public\.is_staff_or_admin\(\)/)
    }
  })

  it('hides jobs views from staff and pins the owner on writes', () => {
    const views = policies.filter((p) => p.includes('ON public.saved_views'))
    for (const p of views) expect(p).toMatch(/page <> 'jobs' OR \(SELECT public\.is_admin\(\)\)/)
    expect(views.find((p) => /FOR INSERT/.test(p))).toMatch(/created_by = \(SELECT auth\.uid\(\)\)/)
    for (const p of policies.filter((p) => p.includes('ON public.favorites'))) {
      expect(p).toMatch(/user_id = \(SELECT auth\.uid\(\)\)/)
    }
  })
})
