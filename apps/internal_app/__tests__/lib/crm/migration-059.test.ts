import { readFileSync } from 'node:fs'
import { join } from 'node:path'

const sql = readFileSync(join(__dirname, '../../../supabase/migrations/059_crm_push_cron.sql'), 'utf8')

it('schedules only the tick, every minute, and holds no secret', () => {
  expect(sql).toMatch(/cron\.schedule\(\s*'crm-push',\s*'\* \* \* \* \*',\s*'SELECT public\.crm_push_tick\(\)'\s*\)/)
  expect(sql).not.toMatch(/secret'|Bearer|http_post/)
})
