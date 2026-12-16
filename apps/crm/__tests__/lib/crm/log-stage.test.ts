import { outcomeDefaults, resolveLogStage, talked } from '@/lib/crm/log-stage'

describe('resolveLogStage', () => {
  it('signed logs without a stage and then converts', () => {
    expect(resolveLogStage('signed')).toEqual({ stage: null, thenConvert: true })
  })
  it('keep stage (empty) sends no stage', () => {
    expect(resolveLogStage('')).toEqual({ stage: null, thenConvert: false })
  })
  it('other stages pass through', () => {
    expect(resolveLogStage('hot')).toEqual({ stage: 'hot', thenConvert: false })
  })
})

describe('outcomeDefaults', () => {
  it.each([
    ['no_answer', 'tomorrow', null],
    ['reached', '3d', null],
    ['callback', 'custom', null],
    ['refused', 'none', { stage: 'lost', lost_reason: 'declined' }],
    ['invalid_number', 'none', { stage: 'lost', lost_reason: 'other' }],
  ] as const)('%s → follow-up %s', (outcome, followUp, suggest) => {
    expect(outcomeDefaults(outcome)).toEqual({ followUp, suggest })
  })
  it('only real conversations ask for content', () => {
    expect(talked('reached')).toBe(true)
    expect(talked('refused')).toBe(true)
    expect(talked('no_answer')).toBe(false)
    expect(talked('invalid_number')).toBe(false)
  })
})
