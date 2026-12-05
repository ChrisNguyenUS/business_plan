import { parseNoteBody, parseNoteRecord } from '@/lib/notes/validation'
import { formatNoteTime } from '@/lib/notes/types'

const ID = '11111111-1111-4111-8111-111111111111'

it('trims the note and limits it to 5000 characters', () => {
  expect(parseNoteBody('  Called, left voicemail \n')).toEqual({ ok: true, value: 'Called, left voicemail' })
  expect(parseNoteBody('  ')).toEqual({ ok: false, error: 'Write something first.' })
  expect(parseNoteBody(undefined)).toEqual({ ok: false, error: 'Write something first.' })
  expect(parseNoteBody('x'.repeat(5001))).toEqual({ ok: false, error: 'Note is too long (at most 5000 characters).' })
})

it('accepts a case or client only', () => {
  expect(parseNoteRecord({ kind: 'client', id: ID })).toEqual({ ok: true, value: { kind: 'client', id: ID } })
  expect(parseNoteRecord({ kind: 'eb3', id: ID })).toEqual({ ok: false, error: 'Unknown record.' })
  expect(parseNoteRecord(null)).toEqual({ ok: false, error: 'Unknown record.' })
})

it('shows note times in Texas time', () => {
  expect(formatNoteTime('2026-12-05T02:05:00Z')).toBe('Dec 4, 2026, 8:05 PM')
})
