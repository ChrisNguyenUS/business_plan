const set = jest.fn()
jest.mock('next/headers', () => ({ cookies: async () => ({ set }) }))
const revalidatePath = jest.fn()
jest.mock('next/cache', () => ({ revalidatePath: (...a: unknown[]) => revalidatePath(...a) }))

import { setLanguage } from '@/actions/language'

describe('setLanguage', () => {
  beforeEach(() => {
    set.mockReset()
    revalidatePath.mockReset()
  })
  it('stores a valid language for a year and refreshes the layout', async () => {
    await setLanguage('vi')
    expect(set).toHaveBeenCalledWith('ia_lang', 'vi', expect.objectContaining({ path: '/', maxAge: 60 * 60 * 24 * 365, sameSite: 'lax' }))
    expect(revalidatePath).toHaveBeenCalledWith('/', 'layout')
  })
  it('ignores anything that is not a language', async () => {
    await setLanguage('de' as never)
    expect(set).not.toHaveBeenCalled()
  })
})
