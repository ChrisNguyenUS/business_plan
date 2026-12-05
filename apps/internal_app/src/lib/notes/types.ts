// Shapes shared by the note db layer, actions and panel. Pure.

export const NOTE_RECORD_KINDS = ['case', 'client'] as const
export type NoteRecordKind = (typeof NOTE_RECORD_KINDS)[number]

export interface NoteRecord {
  kind: NoteRecordKind
  id: string
}

export interface NoteRow {
  id: string
  body: string
  created_at: string
  author_name: string | null
}

export const NOTE_COLUMN: Record<NoteRecordKind, 'case_id' | 'client_id'> = { case: 'case_id', client: 'client_id' }

/** Absolute Texas time, like the EB-3 timeline (a relative time would differ between server and browser). */
export function formatNoteTime(iso: string): string {
  return new Date(iso).toLocaleString('en-US', {
    timeZone: 'America/Chicago',
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  })
}
