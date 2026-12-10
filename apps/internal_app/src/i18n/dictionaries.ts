import { en } from './en'
import { vi } from './vi'
import type { Lang } from './lang'

export type { Dictionary } from './en'

export const dictionaries = { en, vi } as const

export function dictionaryFor(lang: Lang) {
  return dictionaries[lang]
}
