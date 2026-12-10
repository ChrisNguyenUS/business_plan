import { dictionaryFor } from '@/i18n/dictionaries'
import { formatDateShort } from '@/i18n/format'
import type { Lang } from '@/i18n/lang'

const TEXAS = 'America/Chicago'

/** Portal language from the client form; blank or unknown means "never chosen". */
export function readPreferredLanguage(formData: FormData): 'vi' | 'en' | null {
  const v = formData.get('preferred_language')
  return v === 'vi' || v === 'en' ? v : null
}

/** Line under the phone when the client changed it in the portal. */
export function clientPhoneNote(at: string | null | undefined, lang: Lang = 'en'): string | null {
  if (!at) return null
  const date = new Date(at)
  if (Number.isNaN(date.getTime())) return null
  const fmt = (locale: string, options: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat(locale, { timeZone: TEXAS, ...options }).format(date)
  const day =
    lang === 'vi'
      ? formatDateShort(fmt('en-CA', { year: 'numeric', month: '2-digit', day: '2-digit' }), lang)
      : fmt('en-US', { month: 'short', day: 'numeric', year: 'numeric' })
  return dictionaryFor(lang).clients.detail.phoneNote(day)
}
