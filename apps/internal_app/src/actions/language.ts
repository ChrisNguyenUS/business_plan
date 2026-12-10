'use server'

import { cookies } from 'next/headers'
import { revalidatePath } from 'next/cache'
import { LANGS, LANG_COOKIE, LANG_COOKIE_MAX_AGE, type Lang } from '@/i18n/lang'

/** Remembers the language for this browser. Anything else than 'en' or 'vi' is ignored. */
export async function setLanguage(lang: Lang): Promise<void> {
  if (!LANGS.includes(lang)) return
  ;(await cookies()).set(LANG_COOKIE, lang, {
    path: '/',
    maxAge: LANG_COOKIE_MAX_AGE,
    sameSite: 'lax',
    httpOnly: true,
  })
  revalidatePath('/', 'layout')
}
