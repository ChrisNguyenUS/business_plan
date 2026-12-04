import {
  checkPriorityDate,
  describePd,
  type BulletinSnapshot,
  type Chart,
  type Cutoff,
} from '@/lib/eb3/priority-date'

function bulletin(cells: Partial<Cutoff>[], uscis: Chart | null = 'dates_for_filing'): BulletinSnapshot {
  return {
    month: '2026-12-01',
    uscisEmploymentChart: uscis,
    cutoffs: cells.map((c) => ({
      chart: 'final_action',
      category: 'EB3_OW',
      country: 'VN',
      kind: 'date',
      cutoff_date: '2023-01-01',
      ...c,
    })),
  }
}

const check = (priorityDate: string | null, b: BulletinSnapshot | null, path: 'vn_consular' | 'us_aos' = 'vn_consular', category: 'EB3_OW' | 'EB3' = 'EB3_OW') =>
  checkPriorityDate({ priorityDate, path, category, bulletin: b })

describe('checkPriorityDate', () => {
  it('needs a priority date first', () => {
    expect(check(null, bulletin([{}]))).toEqual({ status: 'no_pd' })
  })

  it('says so when there is no bulletin', () => {
    expect(check('2022-01-01', null)).toEqual({ status: 'no_bulletin' })
  })

  it('does not guess when the category has no row (e.g. skilled EB-3 not loaded)', () => {
    expect(check('2022-01-01', bulletin([{}]), 'vn_consular', 'EB3')).toEqual({ status: 'no_bulletin' })
  })

  it('ignores other countries', () => {
    expect(check('2022-01-01', bulletin([{ country: 'CN' }]))).toEqual({ status: 'no_bulletin' })
  })

  it('uses All Chargeability when the bulletin has no Vietnam column (the usual case)', () => {
    expect(check('2022-12-31', bulletin([{ country: 'ALL' }, { country: 'CN', cutoff_date: '2020-01-01' }]))).toMatchObject({
      status: 'current',
      cutoffDate: '2023-01-01',
    })
  })

  it('prefers a Vietnam column over All Chargeability when one is listed', () => {
    expect(
      check('2022-12-31', bulletin([{ country: 'ALL', cutoff_date: '2023-01-01' }, { country: 'VN', cutoff_date: '2022-06-01' }]))
    ).toMatchObject({ status: 'waiting', cutoffDate: '2022-06-01' })
  })

  it('is current when the priority date is earlier than the cutoff', () => {
    expect(check('2022-12-31', bulletin([{}]))).toMatchObject({ status: 'current', cutoffDate: '2023-01-01' })
  })

  it('is still waiting on the cutoff date itself', () => {
    expect(check('2023-01-01', bulletin([{}]))).toMatchObject({ status: 'waiting' })
  })

  it('is waiting after the cutoff and carries the cutoff', () => {
    expect(check('2024-03-15', bulletin([{}]))).toEqual({
      status: 'waiting',
      chart: 'final_action',
      bulletinMonth: '2026-12-01',
      cutoffDate: '2023-01-01',
    })
  })

  it('follows a Current or Unavailable cell', () => {
    expect(check('2030-01-01', bulletin([{ kind: 'current', cutoff_date: null }]))).toMatchObject({ status: 'current' })
    expect(check('2000-01-01', bulletin([{ kind: 'unavailable', cutoff_date: null }]))).toMatchObject({ status: 'unavailable' })
  })

  it('uses Final Action for consular cases and the USCIS chart for adjustment cases', () => {
    const b = bulletin([
      { chart: 'final_action', cutoff_date: '2020-01-01' },
      { chart: 'dates_for_filing', cutoff_date: '2024-01-01' },
    ])
    expect(check('2022-06-01', b, 'vn_consular')).toMatchObject({ status: 'waiting', chart: 'final_action' })
    expect(check('2022-06-01', b, 'us_aos')).toMatchObject({ status: 'current', chart: 'dates_for_filing' })
  })

  it('falls back to Final Action when the bulletin names no USCIS chart', () => {
    const b = bulletin([{ chart: 'final_action', cutoff_date: '2020-01-01' }], null)
    expect(check('2022-06-01', b, 'us_aos')).toMatchObject({ status: 'waiting', chart: 'final_action' })
  })
})

describe('describePd', () => {
  it('spells out the comparison', () => {
    const result = check('2024-03-15', bulletin([{}]))
    expect(describePd(result, '2024-03-15')).toBe(
      'Priority date 03/15/2024 · Final Action, December 2026: 01/01/2023 · Waiting'
    )
  })

  it('handles a Current cell, no date, and no bulletin', () => {
    const current = check('2024-03-15', bulletin([{ kind: 'current', cutoff_date: null }]))
    expect(describePd(current, '2024-03-15')).toBe('Priority date 03/15/2024 · Final Action, December 2026: Current')
    expect(describePd({ status: 'no_pd' }, null)).toBe('No priority date yet. Add it under Dates and numbers.')
    expect(describePd({ status: 'no_bulletin' }, '2024-03-15')).toBe(
      'Priority date 03/15/2024 · No Visa Bulletin data for this category yet.'
    )
  })
})
