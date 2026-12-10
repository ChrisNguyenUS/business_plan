import { dictionaryFor } from './dictionaries'
import type { Lang } from './lang'

export type DateOrder = 'DMY' | 'MDY'

const ISO = /^(\d{4})-(\d{2})-(\d{2})/

const SHORT_MONTHS: Record<Lang, readonly string[]> = {
  en: ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'],
  vi: ['thg 1', 'thg 2', 'thg 3', 'thg 4', 'thg 5', 'thg 6', 'thg 7', 'thg 8', 'thg 9', 'thg 10', 'thg 11', 'thg 12'],
}

/** Display only (storage stays ISO): dd/MM/yyyy in Vietnamese, MM/dd/yyyy in English. Other text comes back unchanged. */
export function formatDate(iso: string, lang: Lang): string {
  const m = ISO.exec(iso)
  if (!m) return iso
  return lang === 'vi' ? `${m[3]}/${m[2]}/${m[1]}` : `${m[2]}/${m[3]}/${m[1]}`
}

/** "4 Mar 1990" / "4 thg 3, 1990": the month is spelled out so day and month cannot be misread. */
export function formatDateShort(iso: string, lang: Lang): string {
  const m = ISO.exec(iso)
  if (!m || +m[2] < 1 || +m[2] > 12) return iso
  const month = SHORT_MONTHS[lang][+m[2] - 1]
  return lang === 'vi' ? `${+m[3]} ${month}, ${m[1]}` : `${+m[3]} ${month} ${m[1]}`
}

/** How a typed "3/4/1990" is read: Vietnamese staff write day first, English UI keeps month first. */
export function dateOrderFor(lang: Lang): DateOrder {
  return lang === 'vi' ? 'DMY' : 'MDY'
}

/** "just now" / "5m ago" / "3d ago", then "Dec 4" / "4 thg 12" after a week. `now` is for tests. */
export function formatTimeAgo(dateString: string, lang: Lang, now: Date = new Date()): string {
  const t = dictionaryFor(lang).list.time
  const date = new Date(dateString)
  const seconds = Math.floor((now.getTime() - date.getTime()) / 1000)
  if (seconds < 60) return t.justNow
  const minutes = Math.floor(seconds / 60)
  if (minutes < 60) return t.minutes(minutes)
  const hours = Math.floor(minutes / 60)
  if (hours < 24) return t.hours(hours)
  const days = Math.floor(hours / 24)
  if (days < 7) return t.days(days)
  if (lang === 'vi') return `${date.getDate()} ${SHORT_MONTHS.vi[date.getMonth()]}`
  return date.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
}

/** Calendar date (YYYY-MM-DD) of a timestamp in Texas time, so evening rows don't show tomorrow's UTC date. */
export function toAppDate(timestamp: string): string {
  const d = new Date(timestamp)
  if (Number.isNaN(d.getTime())) return timestamp
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Chicago', year: 'numeric', month: '2-digit', day: '2-digit' }).format(d)
}

const EN_LONG: Intl.DateTimeFormatOptions = { month: 'short', day: 'numeric', year: 'numeric' }

/** "Dec 4, 2026" / "4 thg 12, 2026" for a timestamp, as the calendar date in Texas. */
export function formatStamp(timestamp: string, lang: Lang): string {
  if (lang === 'vi') return formatDateShort(toAppDate(timestamp), lang)
  return new Date(timestamp).toLocaleDateString('en-US', { timeZone: 'America/Chicago', ...EN_LONG })
}

/** Same look for a date-only value (YYYY-MM-DD): the date is shown as stored, never shifted by a time zone. */
export function formatDay(value: string, lang: Lang): string {
  if (lang === 'vi') return formatDateShort(value.slice(0, 10), lang)
  return new Date(`${value.slice(0, 10)}T00:00:00Z`).toLocaleDateString('en-US', { timeZone: 'UTC', ...EN_LONG })
}

/** "Dec 4" / "4 thg 12" for a calendar day (YYYY-MM-DD). */
export function formatMonthDay(day: string, lang: Lang): string {
  const m = ISO.exec(day)
  if (!m || +m[2] < 1 || +m[2] > 12) return day
  return lang === 'vi' ? `${+m[3]} ${SHORT_MONTHS.vi[+m[2] - 1]}` : `${SHORT_MONTHS.en[+m[2] - 1]} ${+m[3]}`
}

const VI_WEEKDAYS = ['CN', 'Th 2', 'Th 3', 'Th 4', 'Th 5', 'Th 6', 'Th 7'] as const

/** "Mon, Dec 4, 2026" / "Th 2, 4 thg 12, 2026" for a calendar day (YYYY-MM-DD). */
export function formatDayHeading(day: string, lang: Lang): string {
  const date = new Date(`${day}T00:00:00Z`)
  if (lang === 'vi') return Number.isNaN(date.getTime()) ? day : `${VI_WEEKDAYS[date.getUTCDay()]}, ${formatDateShort(day, lang)}`
  return date.toLocaleDateString('en-US', { timeZone: 'UTC', weekday: 'short', ...EN_LONG })
}

/** "3:05 PM" / "15:05" in Texas time. */
export function formatClock(timestamp: string, lang: Lang): string {
  const date = new Date(timestamp)
  if (lang === 'vi') {
    return new Intl.DateTimeFormat('en-GB', { timeZone: 'America/Chicago', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(date)
  }
  return date.toLocaleTimeString('en-US', { timeZone: 'America/Chicago', hour: 'numeric', minute: '2-digit' })
}
