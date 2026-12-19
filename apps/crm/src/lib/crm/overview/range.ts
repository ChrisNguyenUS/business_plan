// apps/crm/src/lib/crm/overview/range.ts
// The dashboard's date range, in the viewer's own zone. Days are zoneDay numbers;
// the range is [startDay, endDay) — endDay is the first day NOT included.
import { dayToIso, isoToDay, zoneDay, zoneDayStart } from '@/lib/crm/tz'

export const RANGE_KEYS = ['today', 'week', '7d', 'month', '30d', 'last_month', 'custom'] as const
export type RangeKey = (typeof RANGE_KEYS)[number]

export type DateRange = {
  key: RangeKey
  startDay: number
  endDay: number
  start: Date
  end: Date
  /** The same number of days right before, for "so với kỳ trước". */
  prevStart: Date
  prevEnd: Date
  /** Inclusive "YYYY-MM-DD" bounds, for links and the custom inputs. */
  from: string
  to: string
}

const MAX_DAYS = 366

function monthStartDay(day: number, back = 0): number {
  const d = new Date(day * 86_400_000)
  return Date.UTC(d.getUTCFullYear(), d.getUTCMonth() - back, 1) / 86_400_000
}

export function parseRange(sp: Record<string, string | string[] | undefined>, now: Date, tz: string): DateRange {
  const one = (v: string | string[] | undefined) => (typeof v === 'string' ? v : undefined)
  const today = zoneDay(now, tz)
  let key = (RANGE_KEYS as readonly string[]).includes(one(sp.range) ?? '') ? (one(sp.range) as RangeKey) : 'month'
  let startDay: number
  let endDay = today + 1
  switch (key) {
    case 'today': startDay = today; break
    case 'week': startDay = today - ((new Date(today * 86_400_000).getUTCDay() + 6) % 7); break // Monday
    case '7d': startDay = today - 6; break
    case '30d': startDay = today - 29; break
    case 'last_month': startDay = monthStartDay(today, 1); endDay = monthStartDay(today); break
    case 'custom': {
      const f = isoToDay(one(sp.from) ?? '')
      const t = isoToDay(one(sp.to) ?? '')
      if (f !== null && t !== null && f <= t && t - f < MAX_DAYS) { startDay = f; endDay = t + 1 }
      else { key = 'month'; startDay = monthStartDay(today) }
      break
    }
    default: startDay = monthStartDay(today)
  }
  const len = endDay - startDay
  return {
    key, startDay, endDay,
    start: zoneDayStart(startDay, tz),
    end: zoneDayStart(endDay, tz),
    prevStart: zoneDayStart(startDay - len, tz),
    prevEnd: zoneDayStart(startDay, tz),
    from: dayToIso(startDay),
    to: dayToIso(endDay - 1),
  }
}
