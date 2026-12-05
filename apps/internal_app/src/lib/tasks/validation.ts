import { isUuid, parseDeadline } from '@/lib/jobs/validation'
import type { Result } from '@/lib/jobs/types'
import { TASK_FIELDS, TASK_LINK_KINDS, type TaskField, type TaskLink } from './types'

// Checked in the browser for an instant message and again in the actions.

export function parseTaskTitle(raw: unknown): Result<string> {
  const title = typeof raw === 'string' ? raw.trim() : ''
  if (title === '') return { ok: false, error: 'Title is required.' }
  // Code points, like Postgres char_length.
  if ([...title].length > 200) return { ok: false, error: 'Title is too long (at most 200 characters).' }
  return { ok: true, value: title }
}

export function parseDueOn(raw: unknown): Result<string | null> {
  const parsed = parseDeadline(typeof raw === 'string' ? raw : '')
  return parsed.ok ? parsed : { ok: false, error: 'Due date must be a real date (YYYY-MM-DD).' }
}

export function parseTaskLink(raw: unknown): Result<TaskLink | null> {
  if (raw === null || raw === undefined) return { ok: true, value: null }
  const link = raw as { kind?: unknown; id?: unknown }
  if (
    typeof link !== 'object' ||
    !(TASK_LINK_KINDS as readonly unknown[]).includes(link.kind) ||
    !isUuid(link.id)
  ) {
    return { ok: false, error: 'Unknown record.' }
  }
  return { ok: true, value: { kind: link.kind as TaskLink['kind'], id: link.id } }
}

export function isTaskField(value: unknown): value is TaskField {
  return typeof value === 'string' && (TASK_FIELDS as readonly string[]).includes(value)
}
