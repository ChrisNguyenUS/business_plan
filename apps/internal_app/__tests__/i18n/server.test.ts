jest.mock('server-only', () => ({}), { virtual: true })

const get = jest.fn()
jest.mock('next/headers', () => ({ cookies: async () => ({ get }) }))
jest.mock('react', () => ({ ...jest.requireActual('react'), cache: <T,>(fn: T) => fn }))

import { getLang, getT } from '@/i18n/server'
import { en } from '@/i18n/en'
import { vi } from '@/i18n/vi'

describe('getLang / getT', () => {
  beforeEach(() => get.mockReset())

  it('reads the ia_lang cookie', async () => {
    get.mockReturnValue({ value: 'vi' })
    expect(await getLang()).toBe('vi')
    expect(get).toHaveBeenCalledWith('ia_lang')
    expect(await getT()).toBe(vi)
  })
  it('falls back to English with no cookie', async () => {
    get.mockReturnValue(undefined)
    expect(await getLang()).toBe('en')
    expect(await getT()).toBe(en)
  })
  it('falls back to English for an invalid cookie', async () => {
    get.mockReturnValue({ value: 'klingon' })
    expect(await getLang()).toBe('en')
    expect(await getT()).toBe(en)
  })
})
