import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { milestoneStages } from '@/lib/eb3/milestones'
import { EB3_STAGES } from '@/lib/eb3/stages'

const sql = readFileSync(join(__dirname, '../../../supabase/migrations/035_eb3_perm_pending.sql'), 'utf8')

function lists(name: string): string[] {
  const match = new RegExp(`ADD CONSTRAINT ${name} CHECK \\([^(]*\\(([^)]*)\\)`).exec(sql)
  if (!match) throw new Error(`not found in 035: ${name}`)
  return match[1].split(',').map((s) => s.trim().replace(/^'|'$/g, ''))
}

describe('migration 035 matches stages.ts', () => {
  const milestones = new Set([...milestoneStages('vn_consular'), ...milestoneStages('us_aos')])

  it('lets a case be in every stage', () => {
    expect(lists('eb3_cases_stage_known')).toEqual([...EB3_STAGES])
  })

  it.each(['eb3_events_milestone_stage_known', 'eb3_milestones_stage_check'])('%s knows every milestone', (name) => {
    expect(lists(name).sort()).toEqual([...milestones].sort())
  })
})
