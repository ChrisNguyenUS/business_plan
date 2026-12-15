import { resolveLogStage } from '@/lib/crm/log-stage'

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
