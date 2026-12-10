'use client'

import { createContext, useContext } from 'react'
import { dictionaryFor } from './dictionaries'
import type { Lang } from './lang'

const LangContext = createContext<Lang>('en')

/** Mounted once in (app)/layout.tsx with the language the server read from the cookie. */
export function I18nProvider({ lang, children }: { lang: Lang; children: React.ReactNode }) {
  return <LangContext.Provider value={lang}>{children}</LangContext.Provider>
}

export function useLang(): Lang {
  return useContext(LangContext)
}

/** Client components: `const t = useT()`, then `t.nav.dashboard`. */
export function useT() {
  return dictionaryFor(useLang())
}

/** Translates a message the server or a parser returned in `error` (see message-catalog.ts). */
export function useErr() {
  return useT().err
}
