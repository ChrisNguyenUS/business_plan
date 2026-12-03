import { Eb3NoteForm } from '@/components/eb3/Eb3NoteForm'
import { STAGE_LABELS } from '@/lib/eb3/stages'
import type { Eb3Event } from '@/lib/eb3/types'

/** The office is in Texas; the server renders in UTC, so name the zone. */
export const APP_TIME_ZONE = 'America/Chicago'

export function formatEventTime(iso: string): string {
  return new Date(iso).toLocaleString('en-US', {
    timeZone: APP_TIME_ZONE,
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  })
}

/** Newest first (the database layer sorts). Stage lines are written by the 021 trigger. */
export function Eb3Timeline({ caseId, events }: { caseId: string; events: Eb3Event[] }) {
  return (
    <section aria-label="Timeline" className="rounded-lg border border-line bg-background">
      <h2 className="border-b border-line px-4 py-2.5 text-sm font-medium text-fg">Timeline</h2>
      <div className="border-b border-line p-3">
        <Eb3NoteForm caseId={caseId} />
      </div>
      {events.length === 0 ? (
        <p className="px-4 py-6 text-center text-sm text-fg-tertiary">Nothing yet.</p>
      ) : (
        <ol className="divide-y divide-line-light">
          {events.map((event) => (
            <li key={event.id} className="px-4 py-2.5 text-sm">
              {event.kind === 'stage_change' ? (
                <p className="text-fg">
                  {event.from_stage ? `${STAGE_LABELS[event.from_stage]} → ` : 'Opened at '}
                  {event.to_stage ? STAGE_LABELS[event.to_stage] : ''}
                </p>
              ) : (
                <p className="whitespace-pre-wrap text-fg">{event.body}</p>
              )}
              <p className="mt-0.5 text-xs text-fg-tertiary">
                {event.author_name ?? 'Someone'} ·{' '}
                <time dateTime={event.created_at}>{formatEventTime(event.created_at)}</time>
                {event.client_visible && (
                  <>
                    {' · '}
                    <span className="text-primary">Visible to client</span>
                  </>
                )}
              </p>
            </li>
          ))}
        </ol>
      )}
    </section>
  )
}
