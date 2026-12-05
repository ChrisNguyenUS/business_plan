import type { SupabaseClient } from '@supabase/supabase-js'
import type { Result } from '@/lib/jobs/types'
import { NOTE_COLUMN, type NoteRecord, type NoteRow } from './types'

// Supabase access for Case/Client notes. RLS (024): staff read and add,
// admins delete, nobody edits.

export type Db = Pick<SupabaseClient, 'from'>

export const NOT_DELETABLE = 'Note not found or not deletable.'

export async function listNotes(db: Db, record: NoteRecord): Promise<NoteRow[]> {
  const { data, error } = await db
    .from('record_notes')
    .select('id, body, created_at, author:profiles!record_notes_author_id_fkey(full_name)')
    .eq(NOTE_COLUMN[record.kind], record.id)
    .order('created_at', { ascending: false })
    .limit(200)
  if (error) throw new Error(error.message)
  return ((data ?? []) as unknown as { id: string; body: string; created_at: string; author: { full_name: string | null } | null }[]).map(
    (raw) => ({ id: raw.id, body: raw.body, created_at: raw.created_at, author_name: raw.author?.full_name ?? null })
  )
}

export async function insertNote(db: Db, record: NoteRecord, body: string): Promise<Result<null>> {
  const { data, error } = await db
    .from('record_notes')
    .insert({ [NOTE_COLUMN[record.kind]]: record.id, body })
    .select('id')
  if (error || !data || data.length === 0) return { ok: false, error: 'Could not save the note.' }
  return { ok: true, value: null }
}

export async function removeNote(db: Db, id: string): Promise<Result<null>> {
  const { data, error } = await db.from('record_notes').delete().eq('id', id).select('id')
  if (error) return { ok: false, error: error.message }
  if (!data || data.length === 0) return { ok: false, error: NOT_DELETABLE }
  return { ok: true, value: null }
}
