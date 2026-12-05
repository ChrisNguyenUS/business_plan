import { buildCommands, filterCommands } from '@/lib/search/commands'

const hrefs = (isAdmin: boolean) => buildCommands({ isAdmin }).map((c) => c.href)

it('offers staff only the pages they may open', () => {
  expect(hrefs(false)).toContain('/dashboard')
  expect(hrefs(false)).toContain('/leads')
  expect(hrefs(false)).not.toContain('/jobs')
  expect(hrefs(false)).not.toContain('/deletion-requests')
  expect(hrefs(true)).toContain('/jobs')
  expect(hrefs(true)).toContain('/deletion-requests')
})

it('offers the four create commands to everyone', () => {
  const create = buildCommands({ isAdmin: false }).filter((c) => c.group === 'Create')
  expect(create.map((c) => [c.label, c.href])).toEqual([
    ['New client', '/clients/new'],
    ['New case', '/cases/new'],
    ['New EB-3 case', '/eb3/new'],
    ['New task', '/dashboard?add=task'],
  ])
})

it('filters by label, ignoring case and accents', () => {
  const all = buildCommands({ isAdmin: true })
  expect(filterCommands(all, 'TRAC').map((c) => c.label)).toEqual(['USCIS Tracker'])
  expect(filterCommands(all, 'new ta').map((c) => c.label)).toEqual(['New task'])
  expect(filterCommands(all, '')).toEqual(all)
})
