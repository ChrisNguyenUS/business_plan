type TimelineKey = { kind: 'talk' | 'stage'; at: string; created_at: string }

/**
 * Newest first by the minute shown on screen, then created_at (newest first).
 * The log action is one transaction, so a conversation and the stage change it caused share created_at;
 * the last tie-break puts the stage change directly above its conversation (effect above cause).
 */
export function compareTimeline(a: TimelineKey, b: TimelineKey): number {
  const minute = (s: string) => Math.floor(new Date(s).getTime() / 60_000)
  return (
    minute(b.at) - minute(a.at) ||
    new Date(b.created_at).getTime() - new Date(a.created_at).getTime() ||
    (a.kind === b.kind ? 0 : a.kind === 'stage' ? -1 : 1)
  )
}
