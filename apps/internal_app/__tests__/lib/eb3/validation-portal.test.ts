import { FIELD_GROUPS, isFieldGroup, parseFieldGroup } from '@/lib/eb3/validation'

const form = (values: Record<string, string>) => ({ get: (name: string) => values[name] ?? null })

describe('the new field groups', () => {
  it('are known groups', () => {
    for (const g of ['job', 'perm', 'uscis', 'nvc', 'consular']) expect(isFieldGroup(g)).toBe(true)
    expect(FIELD_GROUPS).toHaveLength(8)
  })
})

describe('parseFieldGroup job', () => {
  it('trims text, turns blanks into null and reads hours as a number', () => {
    const result = parseFieldGroup('job', form({
      employer_address: ' 12 Main St ', employer_city: 'Charlotte', employer_state: ' NC ', hours_per_week: '37.5',
      job_description: 'Cooks meals.', employer_matched_on: '2026-10-01',
    }))
    expect(result).toEqual({
      ok: true,
      value: {
        employer_address: '12 Main St', employer_city: 'Charlotte', employer_state: 'NC', employer_zip: null, work_location: null,
        work_schedule: null, hours_per_week: 37.5, soc_code: null, job_description: 'Cooks meals.',
        employer_matched_on: '2026-10-01',
      },
    })
  })

  it.each(['abc', '0', '169', '-4', '40.123'])('refuses hours per week %s', (hours) => {
    const result = parseFieldGroup('job', form({ hours_per_week: hours }))
    expect(result.ok).toBe(false)
  })

  it('refuses a description over 5000 characters and a fake date', () => {
    expect(parseFieldGroup('job', form({ job_description: 'x'.repeat(5001) })).ok).toBe(false)
    expect(parseFieldGroup('job', form({ employer_matched_on: '2026-02-31' })).ok).toBe(false)
  })
})

describe('parseFieldGroup perm, uscis, nvc, consular', () => {
  it('reads every field of perm, blanks as null', () => {
    expect(parseFieldGroup('perm', form({ perm_case_number: 'A-12345-67890', eta9089_filed_on: '2026-11-02' }))).toEqual({
      ok: true,
      value: { perm_case_number: 'A-12345-67890', eta9089_filed_on: '2026-11-02', perm_expires_on: null, perm_status: null },
    })
  })

  it('reads every field of uscis, nvc and consular', () => {
    expect(parseFieldGroup('uscis', form({ uscis_status: 'Case was approved' }))).toEqual({
      ok: true, value: { uscis_status: 'Case was approved', i140_notice_on: null },
    })
    expect(parseFieldGroup('nvc', form({ nvc_created_on: '2027-01-05', ds260_status: 'Submitted' }))).toEqual({
      ok: true, value: { nvc_created_on: '2027-01-05', nvc_invoice_id: null, ds260_status: 'Submitted', dq_on: null },
    })
    expect(parseFieldGroup('consular', form({ embassy: 'Ho Chi Minh City', interview_on: '2027-06-01' }))).toEqual({
      ok: true, value: { embassy: 'Ho Chi Minh City', interview_on: '2027-06-01', interview_status: null, visa_issued_on: null },
    })
  })

  it('names the field when a date is not real', () => {
    const result = parseFieldGroup('perm', form({ perm_expires_on: 'soon' }))
    expect(result).toEqual({ ok: false, error: 'PERM expires must be a real date.' })
  })
})
