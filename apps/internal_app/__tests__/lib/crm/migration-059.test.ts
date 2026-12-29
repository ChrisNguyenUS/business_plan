import { readFileSync } from 'node:fs'
import { join } from 'node:path'

const sql = readFileSync(join(__dirname, '../../../supabase/migrations/059_crm_push_cron.sql'), 'utf8')
const jobs = [...sql.matchAll(/^SELECT cron\.schedule\(\s*'([^']+)'/gm)].map((m) => m[1])

it('schedules the tick every minute and its log cleanup once a day, and holds no secret', () => {
  expect(jobs).toEqual(['crm-push', 'crm-push-log'])
  expect(sql).toMatch(/cron\.schedule\(\s*'crm-push',\s*'\* \* \* \* \*',\s*'SELECT public\.crm_push_tick\(\)'\s*\)/)
  expect(sql).toMatch(/cron\.schedule\(\s*'crm-push-log',\s*'\d+ \d+ \* \* \*',/)
  expect(sql).not.toMatch(/secret'|Bearer|http_post/)
})

it('trims only the tick’s own log rows, after 7 days', () => {
  const deletes = sql.match(/DELETE FROM[^$]*/g)
  expect(deletes).toHaveLength(1)
  expect(deletes![0].replace(/\s+/g, ' ').trim()).toBe(
    "DELETE FROM cron.job_run_details WHERE command = 'SELECT public.crm_push_tick()' AND end_time < now() - interval '7 days'",
  )
})
