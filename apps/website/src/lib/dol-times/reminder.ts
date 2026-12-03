// When the monthly DOL reminder email is due (spec 2026-12-02 §7).
import { addMonthsYm, lastDayIso, ymOf } from './format';

/** DOL posts data "as of" the last day of the previous month in the first work week. */
export function needsReminder(today: string, latestPermAsOf: string | null): boolean {
  if (!latestPermAsOf) return true;
  return latestPermAsOf < lastDayIso(addMonthsYm(ymOf(today), -1));
}
