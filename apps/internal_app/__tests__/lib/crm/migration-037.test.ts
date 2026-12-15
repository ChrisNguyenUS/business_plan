import { readFileSync } from 'node:fs'
import { join } from 'node:path'

const sql = readFileSync(join(__dirname, '../../../supabase/migrations/037_crm_sales_role.sql'), 'utf8')

describe('migration 037 sales role', () => {
  it('adds sales to the role check and keeps the three old roles', () => {
    expect(sql).toMatch(/CHECK \(role IN \('admin', 'staff', 'client', 'sales'\)\)/)
  })

  it('lets only admin and sales count as CRM users', () => {
    expect(sql).toMatch(/WHERE id = auth\.uid\(\) AND role IN \('admin', 'sales'\)/)
  })

  it('runs is_crm_user as definer with a fixed search_path and no anon access', () => {
    expect(sql).toMatch(/FUNCTION public\.is_crm_user\(\)[\s\S]*SECURITY DEFINER[\s\S]*SET search_path = public/)
    expect(sql).toMatch(/REVOKE EXECUTE ON FUNCTION public\.is_crm_user\(\) FROM PUBLIC, anon;/)
    expect(sql).toMatch(/GRANT EXECUTE ON FUNCTION public\.is_crm_user\(\) TO authenticated;/)
  })

  it('leaves is_staff_or_admin alone, so sales gets nothing from the old tables', () => {
    expect(sql).not.toMatch(/is_staff_or_admin/)
  })
})
