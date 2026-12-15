// apps/crm/src/lib/crm/format.ts
const TZ = 'America/Chicago'
const SHORT = new Intl.DateTimeFormat('en-GB', { timeZone: TZ, day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
const DATE = new Intl.DateTimeFormat('en-GB', { timeZone: TZ, day: '2-digit', month: '2-digit', year: 'numeric' })

/** "14/12 23:30" in Chicago time. */
export function formatChicago(iso: string): string {
  return SHORT.format(new Date(iso)).replace(',', '')
}

/** "14/12/2026" in Chicago time. */
export function formatChicagoDate(iso: string): string {
  return DATE.format(new Date(iso))
}

const WEEKDAY = new Intl.DateTimeFormat('vi-VN', { timeZone: TZ, weekday: 'long' })

/** "Thứ Ba, 14/01/2026 (Chicago)": the chip on the Today page. */
export function formatChicagoDayLong(d: Date): string {
  return `${WEEKDAY.format(d)}, ${DATE.format(d)} (Chicago)`
}

const PARTS = new Intl.DateTimeFormat('en-US', {
  timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23',
})

type Wall = { year: number; month: number; day: number; hour: number; minute: number; second: number }

function wallClock(t: number): Wall {
  const w: Record<string, number> = {}
  for (const part of PARTS.formatToParts(new Date(t))) if (part.type !== 'literal') w[part.type] = Number(part.value)
  return w as Wall
}

/** Chicago UTC offset in ms at instant t (negative: -6h CST, -5h CDT). */
function offsetMs(t: number): number {
  const w = wallClock(t)
  return Date.UTC(w.year, w.month - 1, w.day, w.hour, w.minute, w.second) - Math.floor(t / 1000) * 1000
}

const pad = (n: number) => String(n).padStart(2, '0')

/** Value for <input type="datetime-local"> showing Chicago wall time, whatever the device's zone. */
export function chicagoInputValue(d: Date): string {
  const w = wallClock(d.getTime())
  return `${w.year}-${pad(w.month)}-${pad(w.day)}T${pad(w.hour)}:${pad(w.minute)}`
}

/**
 * "YYYY-MM-DDTHH:mm" from a datetime-local input, read as Chicago wall time → ISO.
 * null when malformed or not a real date. A fall-back hour that happens twice
 * picks the first (CDT) one; a spring-forward hour that does not exist lands an
 * hour earlier. Both are fine for a sales log.
 */
export function fromChicagoInput(s: string): string | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(s)
  if (!m) return null
  const [y, mo, d, h, mi] = m.slice(1).map(Number)
  if (h > 23 || mi > 59) return null
  const wall = Date.UTC(y, mo - 1, d, h, mi)
  const check = new Date(wall)
  if (check.getUTCMonth() !== mo - 1 || check.getUTCDate() !== d) return null
  let t = wall - offsetMs(wall)
  t = wall - offsetMs(t)
  return new Date(t).toISOString()
}
