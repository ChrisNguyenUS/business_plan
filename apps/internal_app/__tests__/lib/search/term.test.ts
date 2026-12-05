import { MAX_TERM, cleanSearchTerm, clientNameFilter, clientSearchFilter, leadSearchFilter } from '@/lib/search/term'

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

describe('full-name search', () => {
  const words = (w: string) => `or(last_name.ilike.%${w}%,first_name.ilike.%${w}%,middle_name.ilike.%${w}%)`

  it('matches every word of a full name, in any order, across name columns', () => {
    expect(clientSearchFilter('john doe')).toContain(`and(${words('john')},${words('doe')})`)
    expect(clientNameFilter('Nguyen Van An')).toBe(
      `last_name.ilike.%Nguyen Van An%,first_name.ilike.%Nguyen Van An%,and(${words('Nguyen')},${words('Van')},${words('An')})`
    )
  })

  it('keeps one-word searches as they were', () => {
    expect(clientSearchFilter('doe')).not.toContain('and(')
    expect(clientNameFilter('doe')).toBe('last_name.ilike.%doe%,first_name.ilike.%doe%')
  })

  it('matches each word of a lead name', () => {
    expect(leadSearchFilter('doe john')).toBe(
      'full_name.ilike.%doe john%,email.ilike.%doe john%,and(full_name.ilike.%doe%,full_name.ilike.%john%)'
    )
    expect(leadSearchFilter('jane@x.com')).toBe('full_name.ilike.%jane@x.com%,email.ilike.%jane@x.com%')
  })
})
