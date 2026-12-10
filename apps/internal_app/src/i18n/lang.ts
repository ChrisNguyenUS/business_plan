export type Lang = 'en' | 'vi'

export const LANGS: readonly Lang[] = ['en', 'vi']

/** One year, per person, on this browser. Not stored in the database (profiles is shared with the N400 app). */
export const LANG_COOKIE = 'ia_lang'
export const LANG_COOKIE_MAX_AGE = 60 * 60 * 24 * 365

/** Anything that is not exactly 'en' or 'vi' is English: the default for people with no cookie. */
export function parseLang(raw: unknown): Lang {
  return raw === 'vi' ? 'vi' : 'en'
}
