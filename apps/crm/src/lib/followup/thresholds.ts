// apps/crm/src/lib/followup/thresholds.ts
// Calendar days (America/Chicago) since the last conversation. Spec §3.
// Change freely: nothing in the database depends on these numbers.
import type { OpenStage } from '@/lib/crm/stages'

export type Threshold = { yellow: number; red: number }

export const THRESHOLDS: Record<OpenStage, Threshold> = {
  new: { yellow: 0, red: 1 },
  consulting: { yellow: 5, red: 10 },
  hot: { yellow: 2, red: 4 },
  appointment: { yellow: 2, red: 4 }, // used only when there is no date, or after a talk past the date
  deciding: { yellow: 2, red: 5 },
}
