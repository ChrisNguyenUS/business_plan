import { MAX_TERM, cleanSearchTerm } from '@/lib/search/term'

it('removes characters that would change a PostgREST filter', () => {
  expect(cleanSearchTerm('doe,(x)')).toBe('doe x')
  expect(cleanSearchTerm('50% *off* "a\\b"')).toBe('50 off a b')
})

it('keeps Vietnamese letters, emails and receipt numbers', () => {
  expect(cleanSearchTerm('  Nguyễn   Văn  ')).toBe('Nguyễn Văn')
  expect(cleanSearchTerm('john.doe@mail.com')).toBe('john.doe@mail.com')
  expect(cleanSearchTerm('IOE0912345678')).toBe('IOE0912345678')
})

it('cuts very long input and treats non-text as empty', () => {
  expect(cleanSearchTerm('a'.repeat(500))).toHaveLength(MAX_TERM)
  expect(cleanSearchTerm(undefined)).toBe('')
  expect(cleanSearchTerm(42)).toBe('')
  expect(cleanSearchTerm(' ,() ')).toBe('')
})
