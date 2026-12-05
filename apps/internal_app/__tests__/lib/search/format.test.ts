import { personName } from '@/lib/search/format'

it('names a client "Last, First" and drops a missing half', () => {
  expect(personName({ first_name: 'John', last_name: 'Doe' })).toBe('Doe, John')
  expect(personName({ first_name: null, last_name: 'Doe' })).toBe('Doe')
  expect(personName({ first_name: 'John', last_name: null })).toBe('John')
  expect(personName({ first_name: ' ', last_name: '' })).toBe('Unknown client')
  expect(personName(null)).toBe('Unknown client')
})
