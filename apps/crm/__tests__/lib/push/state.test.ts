import { isIos, pushState, type PushEnv } from '@/lib/push/state'

const env = (over: Partial<PushEnv> = {}): PushEnv => ({ supported: true, ios: false, standalone: false, permission: 'default', subscribed: false, ...over })

describe('pushState', () => {
  it.each([
    ['iPhone in a Safari tab, even without the APIs', { ios: true, supported: false }, 'install'],
    ['iPhone from the Home Screen icon', { ios: true, standalone: true }, 'off'],
    ['old browser', { supported: false }, 'unsupported'],
    ['refused by the user', { permission: 'denied' }, 'blocked'],
    ['allowed but the phone lost the subscription', { permission: 'granted' }, 'off'],
    ['allowed and subscribed', { permission: 'granted', subscribed: true }, 'on'],
  ] as [string, Partial<PushEnv>, string][])('%s', (_name, over, expected) => {
    expect(pushState(env(over))).toBe(expected)
  })
})

describe('isIos', () => {
  it('knows iPhone and iPad (which claims to be a Mac), not a Mac or Android', () => {
    expect(isIos('Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X)', 5)).toBe(true)
    expect(isIos('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)', 5)).toBe(true)
    expect(isIos('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)', 0)).toBe(false)
    expect(isIos('Mozilla/5.0 (Linux; Android 15; Pixel 9)', 5)).toBe(false)
  })
})
