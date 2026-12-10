import 'server-only'
import { cache } from 'react'
import { cookies } from 'next/headers'
import { dictionaryFor } from './dictionaries'
import { LANG_COOKIE, parseLang, type Lang } from './lang'

/** The signed-in person's language, from the cookie only (never from anything the browser sends in a request body). */
export const getLang = cache(async (): Promise<Lang> => parseLang((await cookies()).get(LANG_COOKIE)?.value))

/** Server components: `const t = await getT()`, then `t.nav.dashboard`. */
export async function getT() {
  return dictionaryFor(await getLang())
}
