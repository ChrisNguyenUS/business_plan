// apps/internal_app/__tests__/lib/jobs/documents.test.ts
import { jobStoragePath, newDocumentCount, parseJobDocument } from '@/lib/jobs/documents'

const form = (fields: Record<string, string>) => ({ get: (k: string) => fields[k] ?? null })

describe('parseJobDocument', () => {
  it('trims and keeps optional fields empty as null', () => {
    expect(parseJobDocument(form({ title_en: '  EIN letter ', title_vi: '', due_on: '', instructions: '  ' }))).toEqual({
      ok: true,
      value: { titleEn: 'EIN letter', titleVi: null, dueOn: null, instructions: null },
    })
    expect(parseJobDocument(form({ title_en: 'ID', title_vi: 'Giấy tờ', due_on: '2026-12-20', instructions: 'Both sides' }))).toEqual({
      ok: true,
      value: { titleEn: 'ID', titleVi: 'Giấy tờ', dueOn: '2026-12-20', instructions: 'Both sides' },
    })
  })

  it('refuses a missing name, long text and a fake date', () => {
    expect(parseJobDocument(form({ title_en: ' ' }))).toEqual({ ok: false, error: 'Document name is required.' })
    expect(parseJobDocument(form({ title_en: 'x'.repeat(201) }))).toEqual({ ok: false, error: 'Document name is too long (at most 200 characters).' })
    expect(parseJobDocument(form({ title_en: 'a', title_vi: 'x'.repeat(201) }))).toEqual({ ok: false, error: 'Vietnamese name is too long (at most 200 characters).' })
    expect(parseJobDocument(form({ title_en: 'a', instructions: 'x'.repeat(2001) }))).toEqual({ ok: false, error: 'Instructions are too long (at most 2000 characters).' })
    expect(parseJobDocument(form({ title_en: 'a', due_on: '2026-02-30' }))).toEqual({ ok: false, error: 'Due date must be a real date.' })
  })
})

describe('jobStoragePath and newDocumentCount', () => {
  it('builds an id-only path under jobs/', () => {
    expect(jobStoragePath('j', 'r', 'f', 'image/png')).toBe('jobs/j/r/f.png')
  })

  it('counts only uploaded documents and accepts a missing embed', () => {
    expect(newDocumentCount([{ status: 'uploaded' }, { status: 'approved' }, { status: 'uploaded' }])).toBe(2)
    expect(newDocumentCount(undefined)).toBe(0)
    expect(newDocumentCount(null)).toBe(0)
  })
})
