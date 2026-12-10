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
export function formatNoteTime(iso: string, lang: 'en' | 'vi' = 'en'): string {
  if (lang === 'vi') {
    const parts = Object.fromEntries(
      new Intl.DateTimeFormat('en-GB', {
        timeZone: 'America/Chicago',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
        hourCycle: 'h23',
      })
        .formatToParts(new Date(iso))
        .map((p) => [p.type, p.value])
    )
    return `${parts.hour}:${parts.minute}, ${parts.day}/${parts.month}/${parts.year}`
  }
  return new Date(iso).toLocaleString('en-US', {
    timeZone: 'America/Chicago',
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  })
}
