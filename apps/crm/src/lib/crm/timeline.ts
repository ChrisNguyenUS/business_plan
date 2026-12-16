/** Newest first by the minute shown on screen, then by created_at (newest first) so a cause sits below its effect. */
export function compareTimeline(a: { at: string; created_at: string }, b: { at: string; created_at: string }): number {
  const minute = (s: string) => Math.floor(new Date(s).getTime() / 60_000)
  return minute(b.at) - minute(a.at) || new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
}
