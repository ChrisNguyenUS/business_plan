import { isTaskField, parseDueOn, parseTaskLink, parseTaskTitle } from '@/lib/tasks/validation'
import { recordHref } from '@/lib/tasks/types'

const ID = '11111111-1111-4111-8111-111111111111'

it('trims the title and limits it to 200 characters', () => {
  expect(parseTaskTitle('  Call client  ')).toEqual({ ok: true, value: 'Call client' })
  expect(parseTaskTitle('   ')).toEqual({ ok: false, error: 'Title is required.' })
  expect(parseTaskTitle(42)).toEqual({ ok: false, error: 'Title is required.' })
  expect(parseTaskTitle('x'.repeat(201))).toEqual({ ok: false, error: 'Title is too long (at most 200 characters).' })
  expect(parseTaskTitle('ạ'.repeat(200))).toEqual({ ok: true, value: 'ạ'.repeat(200) })
})

it('accepts a blank or real due date', () => {
  expect(parseDueOn('')).toEqual({ ok: true, value: null })
  expect(parseDueOn(null)).toEqual({ ok: true, value: null })
  expect(parseDueOn('2026-12-05')).toEqual({ ok: true, value: '2026-12-05' })
  expect(parseDueOn('2026-02-30')).toEqual({ ok: false, error: 'Due date must be a real date (YYYY-MM-DD).' })
})

it('accepts no link or one known record', () => {
  expect(parseTaskLink(null)).toEqual({ ok: true, value: null })
  expect(parseTaskLink(undefined)).toEqual({ ok: true, value: null })
  expect(parseTaskLink({ kind: 'eb3', id: ID })).toEqual({ ok: true, value: { kind: 'eb3', id: ID } })
  expect(parseTaskLink({ kind: 'lead', id: ID })).toEqual({ ok: false, error: 'Unknown record.' })
  expect(parseTaskLink({ kind: 'case', id: 'x' })).toEqual({ ok: false, error: 'Unknown record.' })
})

it('knows the editable fields and record pages', () => {
  expect(isTaskField('title')).toBe(true)
  expect(isTaskField('owner_id')).toBe(false)
  expect(recordHref({ kind: 'case', id: ID })).toBe(`/cases/${ID}`)
  expect(recordHref({ kind: 'client', id: ID })).toBe(`/clients/${ID}`)
  expect(recordHref({ kind: 'eb3', id: ID })).toBe(`/eb3/${ID}`)
})
