// Source dictionary. vi.ts must have the same keys (typed as Dictionary), so a
// missing translation is a compile error. Leaves are strings, or functions for
// plurals and parameters. Official names (N-400, I-485, PERM, USCIS...) stay English.

export const en = {
  language: {
    label: 'Language',
    vi: 'Tiếng Việt',
    en: 'English',
  },
}

export type Dictionary = typeof en
