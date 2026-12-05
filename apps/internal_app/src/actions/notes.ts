'use server'

import { revalidatePath } from 'next/cache'
import { createClient } from '@/lib/supabase/server'
import { getCurrentAdminId } from '@/lib/auth/is-admin'
import { isUuid } from '@/lib/jobs/validation'
import type { Result } from '@/lib/jobs/types'
import { insertNote, removeNote } from '@/lib/notes/notes-db'
import { parseNoteBody, parseNoteRecord } from '@/lib/notes/validation'

// Case/Client notes. RLS (024): staff add, admins delete; checked here first
// so staff get a clear message instead of a refused delete.

function after<T>(result: Result<T>): Result<T> {
  if (result.ok) revalidatePath('/', 'layout')
  return result
}

export async function addNote(record: unknown, body: unknown): Promise<Result<null>> {
  const target = parseNoteRecord(record)
  if (!target.ok) return target
  const text = parseNoteBody(body)
  if (!text.ok) return text
  return after(await insertNote(await createClient(), target.value, text.value))
}

export async function deleteNote(id: unknown): Promise<Result<null>> {
  if (!isUuid(id)) return { ok: false, error: 'Unknown note.' }
  if (!(await getCurrentAdminId())) return { ok: false, error: 'Only an admin can delete notes.' }
  return after(await removeNote(await createClient(), id))
}
