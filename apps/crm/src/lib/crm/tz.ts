// apps/crm/src/lib/crm/tz.ts
// Dates and times in one staff member's own time zone (profiles.timezone, 041).
// Pure functions; formatters are cached per zone.

const cache = new Map<string, Intl.DateTimeFormat>()
function fmt(key: string, locale: string, options: Intl.DateTimeFormatOptions): Intl.DateTimeFormat {
  let f = cache.get(key)
  if (!f) {
    f = new Intl.DateTimeFormat(locale, options)
    cache.set(key, f)
  }
  return f
}

const shortFmt = (tz: string) => fmt(`short|${tz}`, 'en-GB', { timeZone: tz, day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
const dateFmt = (tz: string) => fmt(`date|${tz}`, 'en-GB', { timeZone: tz, day: '2-digit', month: '2-digit', year: 'numeric' })
const timeFmt = (tz: string) => fmt(`time|${tz}`, 'en-GB', { timeZone: tz, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
const weekdayFmt = (tz: string) => fmt(`weekday|${tz}`, 'vi-VN', { timeZone: tz, weekday: 'long' })
const partsFmt = (tz: string) =>
  fmt(`parts|${tz}`, 'en-US', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' })

/** "14/12 23:30" */
export function formatShort(iso: string, tz: string): string {
  return shortFmt(tz).format(new Date(iso)).replace(',', '')
}

/** "14/12/2026" */
export function formatDate(iso: string, tz: string): string {
  return dateFmt(tz).format(new Date(iso))
}

/** "23:30" */
export function formatTime(iso: string, tz: string): string {
  return timeFmt(tz).format(new Date(iso))
}

/** "Thứ Ba, 14/01/2026" */
export function formatDayLong(d: Date, tz: string): string {
  return `${weekdayFmt(tz).format(d)}, ${dateFmt(tz).format(d)}`
}

type Wall = { year: number; month: number; day: number; hour: number; minute: number; second: number }

function wallClock(t: number, tz: string): Wall {
  const w: Record<string, number> = {}
  for (const part of partsFmt(tz).formatToParts(new Date(t))) if (part.type !== 'literal') w[part.type] = Number(part.value)
  return w as Wall
}

/** Zone offset in ms at instant t. */
function offsetMs(t: number, tz: string): number {
  const w = wallClock(t, tz)
  return Date.UTC(w.year, w.month - 1, w.day, w.hour, w.minute, w.second) - Math.floor(t / 1000) * 1000
}

/** Wall time (UTC fields of `wall`) in the zone → instant. DST edge: first of a repeated hour; a missing hour lands an hour earlier. */
function fromWall(wall: number, tz: string): number {
  const t = wall - offsetMs(wall, tz)
  return wall - offsetMs(t, tz)
}

/** Calendar day number (days since 1970-01-01) of `d` in the zone. */
export function zoneDay(d: Date, tz: string): number {
  const w = wallClock(d.getTime(), tz)
  return Math.round(Date.UTC(w.year, w.month - 1, w.day) / 86_400_000)
}

const pad = (n: number) => String(n).padStart(2, '0')

/** Value for <input type="datetime-local"> showing the zone's wall time, whatever the device zone. */
export function zoneInputValue(d: Date, tz: string): string {
  const w = wallClock(d.getTime(), tz)
  return `${w.year}-${pad(w.month)}-${pad(w.day)}T${pad(w.hour)}:${pad(w.minute)}`
}

/** "YYYY-MM-DDTHH:mm" read as the zone's wall time → ISO; null when malformed or not a real date. */
export function fromZoneInput(s: string, tz: string): string | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(s)
  if (!m) return null
  const [y, mo, d, h, mi] = m.slice(1).map(Number)
  if (h > 23 || mi > 59) return null
  const wall = Date.UTC(y, mo - 1, d, h, mi)
  const check = new Date(wall)
  if (check.getUTCMonth() !== mo - 1 || check.getUTCDate() !== d) return null
  return new Date(fromWall(wall, tz)).toISOString()
}

export const QUICK_FOLLOW_UPS = ['2h', 'tomorrow', '3d', '1w'] as const
export type QuickFollowUp = (typeof QUICK_FOLLOW_UPS)[number]

/** Default time of day for "Ngày mai / 3 ngày nữa / 1 tuần nữa". */
export const FOLLOW_UP_TIME = '09:00'

/** Minutes after midnight of "HH:MM", or null. */
function timeOfDay(s: string): number | null {
  const m = /^(\d{2}):(\d{2})$/.exec(s)
  if (!m) return null
  const h = Number(m[1]), mi = Number(m[2])
  return h > 23 || mi > 59 ? null : h * 60 + mi
}

/** Due time of a quick pick: 2 hours from now, or `time` (user zone, default 09:00) 1 / 3 / 7 days later. */
export function quickFollowUp(kind: QuickFollowUp, now: Date, tz: string, time: string = FOLLOW_UP_TIME): string {
  if (kind === '2h') return new Date(now.getTime() + 2 * 3_600_000).toISOString()
  const days = kind === 'tomorrow' ? 1 : kind === '3d' ? 3 : 7
  const minutes = timeOfDay(time) ?? (timeOfDay(FOLLOW_UP_TIME) as number)
  const target = (zoneDay(now, tz) + days) * 86_400_000 + minutes * 60_000
  return new Date(fromWall(target, tz)).toISOString()
}

/** Instant of 00:00 in the zone on calendar day `day` (zoneDay scale). */
export function zoneDayStart(day: number, tz: string): Date {
  return new Date(fromWall(day * 86_400_000, tz))
}

/** "YYYY-MM-DD" of a zoneDay number. */
export function dayToIso(day: number): string {
  return new Date(day * 86_400_000).toISOString().slice(0, 10)
}

/** zoneDay number of "YYYY-MM-DD", or null. */
export function isoToDay(s: string): number | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s)
  if (!m) return null
  const t = Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]))
  if (dayToIso(t / 86_400_000) !== s) return null
  return t / 86_400_000
}
