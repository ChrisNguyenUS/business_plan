import { isUuid } from '@/lib/jobs/validation'
import type { Result } from '@/lib/jobs/types'
import { NOTE_RECORD_KINDS, type NoteRecord } from './types'

export function parseNoteBody(raw: unknown): Result<string> {
  const body = typeof raw === 'string' ? raw.trim() : ''
  if (body === '') return { ok: false, error: 'Write something first.' }
  if ([...body].length > 5000) return { ok: false, error: 'Note is too long (at most 5000 characters).' }
  return { ok: true, value: body }
}

export function parseNoteRecord(raw: unknown): Result<NoteRecord> {
  const record = raw as { kind?: unknown; id?: unknown } | null
  if (
    !record ||
    typeof record !== 'object' ||
    !(NOTE_RECORD_KINDS as readonly unknown[]).includes(record.kind) ||
    !isUuid(record.id)
  ) {
    return { ok: false, error: 'Unknown record.' }
  }
  return { ok: true, value: { kind: record.kind as NoteRecord['kind'], id: record.id } }
}
