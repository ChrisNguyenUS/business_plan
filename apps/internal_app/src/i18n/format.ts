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
