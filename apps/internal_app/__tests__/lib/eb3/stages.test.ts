import {
  EB3_STAGES,
  STAGE_LABELS,
  canChangePath,
  isEb3Category,
  isEb3Path,
  isEb3Stage,
  isStageAllowed,
  kanbanStages,
  stageTone,
  stagesForPath,
} from '@/lib/eb3/stages'

describe('stagesForPath', () => {
  it('gives the consular path the shared stages, its own seven, then the side stages', () => {
    expect(stagesForPath('vn_consular')).toEqual([
      'screening', 'contract', 'employer_match', 'perm_pending', 'perm_filed', 'perm_approved', 'i140_filed', 'i140_approved', 'waiting_pd',
      'nvc', 'ds260_submitted', 'dq', 'interview_scheduled', 'consular_interview', 'visa_issued', 'entered_us',
      'on_hold', 'cancelled',
    ])
  })

  it('gives the adjustment path its own three instead', () => {
    const stages = stagesForPath('us_aos')
    expect(stages).toContain('green_card')
    expect(stages).not.toContain('nvc')
    expect(stages).toHaveLength(14)
  })
})

describe('isStageAllowed', () => {
  it.each([
    ['vn_consular', 'i485_filed', false],
    ['us_aos', 'consular_interview', false],
    ['us_aos', 'screening', true],
    ['us_aos', 'cancelled', true],
    ['vn_consular', 'entered_us', true],
    ['us_aos', 'dq', false],
    ['vn_consular', 'dq', true],
  ] as const)('%s → %s is %s', (path, stage, allowed) => {
    expect(isStageAllowed(path, stage)).toBe(allowed)
  })
})

describe('canChangePath', () => {
  it('allows a path change only before the branches split', () => {
    expect(canChangePath('waiting_pd')).toBe(true)
    expect(canChangePath('on_hold')).toBe(true)
    expect(canChangePath('nvc')).toBe(false)
    expect(canChangePath('green_card')).toBe(false)
  })
})

describe('kanbanStages', () => {
  it('hides On hold and Cancelled unless asked', () => {
    expect(kanbanStages('vn_consular', false)).not.toContain('on_hold')
    expect(kanbanStages('vn_consular', true).slice(-2)).toEqual(['on_hold', 'cancelled'])
  })
})

describe('labels and guards', () => {
  it('labels every stage, each label once', () => {
    const labels = EB3_STAGES.map((s) => STAGE_LABELS[s])
    expect(labels.every(Boolean)).toBe(true)
    expect(new Set(labels).size).toBe(labels.length)
  })

  it('rejects unknown keys', () => {
    expect(isEb3Stage('screening')).toBe(true)
    expect(isEb3Stage('bogus')).toBe(false)
    expect(isEb3Stage(null)).toBe(false)
    expect(isEb3Path('us_aos')).toBe(true)
    expect(isEb3Path('US')).toBe(false)
    expect(isEb3Category('EB3_OW')).toBe(true)
    expect(isEb3Category('EB2')).toBe(false)
  })

  it('colours the end states', () => {
    expect(stageTone('cancelled')).toBe('red')
    expect(stageTone('on_hold')).toBe('amber')
    expect(stageTone('green_card')).toBe('green')
    expect(stageTone('screening')).toBe('gray')
    expect(stageTone('nvc')).toBe('blue')
  })
})
