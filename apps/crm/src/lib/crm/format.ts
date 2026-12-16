// apps/crm/src/lib/crm/format.ts
// Chicago-only helpers, kept for callers that have no user zone (AI assistant
// prompts, legacy date fields). New UI uses ./tz with the user's own zone.
import { formatDate, formatDayLong, formatShort, fromZoneInput, zoneInputValue } from './tz'

const TZ = 'America/Chicago'

/** "14/12 23:30" in Chicago time. */
export function formatChicago(iso: string): string {
  return formatShort(iso, TZ)
}

/** "14/12/2026" in Chicago time. */
export function formatChicagoDate(iso: string): string {
  return formatDate(iso, TZ)
}

/** "Thứ Ba, 14/01/2026 (Chicago)". */
export function formatChicagoDayLong(d: Date): string {
  return `${formatDayLong(d, TZ)} (Chicago)`
}

/** Value for <input type="datetime-local"> showing Chicago wall time, whatever the device's zone. */
export function chicagoInputValue(d: Date): string {
  return zoneInputValue(d, TZ)
}

/** "YYYY-MM-DDTHH:mm" read as Chicago wall time → ISO; null when malformed or not a real date. */
export function fromChicagoInput(s: string): string | null {
  return fromZoneInput(s, TZ)
}
