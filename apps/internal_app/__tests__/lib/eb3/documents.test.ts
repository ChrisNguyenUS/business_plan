import {
  ageOn,
  checkFile,
  checklistFor,
  describeReview,
  formatBytes,
  missingChecklist,
  parseCategory,
  parseRequest,
  parseReview,
  storagePath,
  type ChecklistPerson,
} from '@/lib/eb3/documents'

const form = (values: Record<string, string>) => ({ get: (name: string) => values[name] ?? null })
const CAT = '22222222-2222-4222-8222-222222222222'
const DEP = '33333333-3333-4333-8333-333333333333'
const principal: ChecklistPerson = { dependentId: null, relation: 'principal', dateOfBirth: null }
const spouse: ChecklistPerson = { dependentId: DEP, relation: 'spouse', dateOfBirth: '1990-01-01' }

describe('ageOn', () => {
  it('counts whole years, turning a year older on the birthday', () => {
    expect(ageOn('2010-12-06', '2026-12-06')).toBe(16)
    expect(ageOn('2010-12-07', '2026-12-06')).toBe(15)
    expect(ageOn('2010-02-28', '2026-03-01')).toBe(16)
  })
})

describe('checklistFor', () => {
  it('asks the principal for the marriage certificate only when there is a spouse', () => {
    expect(checklistFor(principal, false, '2026-12-06')).toEqual(['passport', 'birth_certificate', 'police_clearance', 'photo'])
    expect(checklistFor(principal, true, '2026-12-06')).toContain('marriage_certificate')
  })

  it('asks a spouse for passport, birth certificate and police clearance', () => {
    expect(checklistFor(spouse, true, '2026-12-06')).toEqual(['passport', 'birth_certificate', 'police_clearance'])
  })

  it('asks a child for a police clearance from 16, and when the birth date is unknown', () => {
    const child = (dateOfBirth: string | null): ChecklistPerson => ({ dependentId: DEP, relation: 'child', dateOfBirth })
    expect(checklistFor(child('2010-12-06'), true, '2026-12-06')).toContain('police_clearance')
    expect(checklistFor(child('2010-12-07'), true, '2026-12-06')).toEqual(['passport', 'birth_certificate'])
    expect(checklistFor(child(null), true, '2026-12-06')).toContain('police_clearance')
  })
})

describe('missingChecklist', () => {
  it('lists every item for everyone the first time, with both titles', () => {
    const items = missingChecklist([principal, spouse], [], '2026-12-06')
    expect(items).toHaveLength(8)
    expect(items[0]).toEqual({ dependentId: null, templateKey: 'passport', titleEn: 'Passport', titleVi: 'Hộ chiếu' })
    expect(items.filter((i) => i.dependentId === DEP).map((i) => i.templateKey)).toEqual(['passport', 'birth_certificate', 'police_clearance'])
  })

  it('missingChecklist skips what exists, per person, and ignores non-checklist documents', () => {
    const existing = [
      { dependent_id: null, template_key: 'passport' },
      { dependent_id: DEP, template_key: 'passport' },
      { dependent_id: null, template_key: null },
    ]
    const items = missingChecklist([principal, spouse], existing, '2026-12-06')
    expect(items.some((i) => i.templateKey === 'passport')).toBe(false)
    expect(items).toHaveLength(6)
    expect(missingChecklist([principal, spouse], [...existing, ...items.map((i) => ({ dependent_id: i.dependentId, template_key: i.templateKey }))], '2026-12-06')).toEqual([])
  })
})

describe('parseRequest', () => {
  const ok = { category_id: CAT, title_en: '  Passport  ', title_vi: 'Hộ chiếu', required: 'on', due_on: '2027-01-15', instructions: ' All pages ' }

  it('trims and reads every field', () => {
    expect(parseRequest(form({ ...ok, dependent_id: DEP }))).toEqual({
      ok: true,
      value: { dependentId: DEP, categoryId: CAT, titleEn: 'Passport', titleVi: 'Hộ chiếu', required: true, dueOn: '2027-01-15', instructions: 'All pages' },
    })
  })

  it('treats blanks as the principal, not required, no date, no instructions', () => {
    expect(parseRequest(form({ category_id: CAT, title_en: 'Photo' }))).toEqual({
      ok: true,
      value: { dependentId: null, categoryId: CAT, titleEn: 'Photo', titleVi: null, required: false, dueOn: null, instructions: null },
    })
  })

  it('refuses bad input with a readable message', () => {
    expect(parseRequest(form({ ...ok, dependent_id: 'x' }))).toEqual({ ok: false, error: 'Unknown person.' })
    expect(parseRequest(form({ ...ok, category_id: '' }))).toEqual({ ok: false, error: 'Pick a category.' })
    expect(parseRequest(form({ ...ok, title_en: '   ' }))).toEqual({ ok: false, error: 'Document name is required.' })
    expect(parseRequest(form({ ...ok, title_en: 'x'.repeat(201) }))).toEqual({ ok: false, error: 'Document name is too long (at most 200 characters).' })
    expect(parseRequest(form({ ...ok, title_vi: 'x'.repeat(201) }))).toEqual({ ok: false, error: 'Vietnamese name is too long (at most 200 characters).' })
    expect(parseRequest(form({ ...ok, due_on: '2027-02-30' }))).toEqual({ ok: false, error: 'Due date must be a real date.' })
    expect(parseRequest(form({ ...ok, instructions: 'x'.repeat(2001) }))).toEqual({ ok: false, error: 'Instructions are too long (at most 2000 characters).' })
  })
})

describe('parseReview and describeReview', () => {
  it('needs a reason for action required', () => {
    expect(parseReview(form({ status: 'action_required', review_note: '  ' }))).toEqual({ ok: false, error: 'Tell the client what to fix.' })
    expect(parseReview(form({ status: 'action_required', review_note: 'Scan is blurry' }))).toEqual({
      ok: true,
      value: { status: 'action_required', reviewNote: 'Scan is blurry', internalNote: null },
    })
  })

  it('refuses an unknown status and long notes', () => {
    expect(parseReview(form({ status: 'lost' }))).toEqual({ ok: false, error: 'Unknown status.' })
    expect(parseReview(form({ status: 'approved', review_note: 'x'.repeat(2001) }))).toEqual({
      ok: false,
      error: 'The note for the client is too long (at most 2000 characters).',
    })
    expect(parseReview(form({ status: 'approved', internal_note: 'x'.repeat(2001) }))).toEqual({
      ok: false,
      error: 'The internal note is too long (at most 2000 characters).',
    })
  })

  it('names what changed without quoting any note', () => {
    const prev = { status: 'uploaded' as const, review_note: null, internal_note: null }
    const text = describeReview(prev, { status: 'approved', reviewNote: 'Looks good', internalNote: 'SECRET' })
    expect(text).toBe('status: Approved, client note updated, internal note updated')
    expect(text).not.toContain('SECRET')
    expect(describeReview(prev, { status: 'uploaded', reviewNote: null, internalNote: null })).toBe('')
  })
})

describe('parseCategory', () => {
  it('reads both names and the order', () => {
    expect(parseCategory(form({ name_en: ' Tax ', name_vi: ' Thuế ', position: '70' }))).toEqual({
      ok: true,
      value: { nameEn: 'Tax', nameVi: 'Thuế', position: 70 },
    })
    expect(parseCategory(form({ name_en: 'Tax', name_vi: 'Thuế' }))).toEqual({ ok: true, value: { nameEn: 'Tax', nameVi: 'Thuế', position: 0 } })
  })

  it('refuses blanks, long names and a bad order', () => {
    expect(parseCategory(form({ name_vi: 'Thuế' }))).toEqual({ ok: false, error: 'English name is required.' })
    expect(parseCategory(form({ name_en: 'Tax' }))).toEqual({ ok: false, error: 'Vietnamese name is required.' })
    expect(parseCategory(form({ name_en: 'x'.repeat(81), name_vi: 'a' }))).toEqual({ ok: false, error: 'Names are at most 80 characters.' })
    expect(parseCategory(form({ name_en: 'a', name_vi: 'b', position: '1.5' }))).toEqual({ ok: false, error: 'Order must be a whole number from 0 to 9999.' })
  })
})

describe('checkFile and storagePath', () => {
  it('accepts PDF, JPG and PNG up to exactly 10 MB', () => {
    expect(checkFile({ type: 'application/pdf', size: 10_485_760 })).toEqual({ ok: true, value: 'application/pdf' })
    expect(checkFile({ type: 'image/jpeg', size: 1 })).toEqual({ ok: true, value: 'image/jpeg' })
  })

  it('refuses other types, empty files and anything over 10 MB', () => {
    expect(checkFile({ type: 'image/heic', size: 10 })).toEqual({ ok: false, error: 'Only PDF, JPG or PNG files.' })
    expect(checkFile({ type: 'toString', size: 10 })).toEqual({ ok: false, error: 'Only PDF, JPG or PNG files.' })
    expect(checkFile({ type: 'application/pdf', size: 0 })).toEqual({ ok: false, error: 'The file is empty.' })
    expect(checkFile({ type: 'application/pdf', size: 10_485_761 })).toEqual({ ok: false, error: 'The file is larger than 10 MB.' })
  })

  it('builds the object path from ids only', () => {
    expect(storagePath('c', 'r', 'f', 'image/jpeg')).toBe('eb3/c/r/f.jpg')
    expect(storagePath('c', 'r', 'f', 'application/pdf')).toBe('eb3/c/r/f.pdf')
  })

  it('formats sizes for people', () => {
    expect(formatBytes(512)).toBe('1 KB')
    expect(formatBytes(320_000)).toBe('313 KB')
    expect(formatBytes(2_500_000)).toBe('2.4 MB')
  })
})
