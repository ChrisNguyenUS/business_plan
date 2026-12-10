import { LANG_COOKIE, parseLang } from '@/i18n/lang'

describe('parseLang', () => {
  it('accepts the two languages', () => {
    expect(parseLang('vi')).toBe('vi')
    expect(parseLang('en')).toBe('en')
  })
  it('falls back to English for anything else', () => {
    for (const raw of [undefined, null, '', 'fr', 'VI', 'vi ', 42, {}]) expect(parseLang(raw)).toBe('en')
  })
  it('uses the documented cookie name', () => {
    expect(LANG_COOKIE).toBe('ia_lang')
  })
})
