import { memoryDailyLimiter, aiDayKey, dailyLimitFromEnv } from '@/lib/ai/limit'

const at = (iso: string) => () => new Date(iso).getTime()

it('allows up to max per user per day then refuses', () => {
  const l = memoryDailyLimiter(2, at('2026-12-08T15:00:00Z'))
  expect(l.allow('u1')).toBe(true)
  expect(l.allow('u1')).toBe(true)
  expect(l.allow('u1')).toBe(false)
  expect(l.allow('u2')).toBe(true)
})

it('resets on a new Texas day', () => {
  let t = new Date('2026-12-08T15:00:00Z').getTime()
  const l = memoryDailyLimiter(1, () => t)
  expect(l.allow('u1')).toBe(true)
  expect(l.allow('u1')).toBe(false)
  t = new Date('2026-12-09T15:00:00Z').getTime()
  expect(l.allow('u1')).toBe(true)
})

it('keys by the Texas calendar day, not UTC', () => {
  // 02:00 UTC on the 9th is still the 8th in Texas (CST).
  expect(aiDayKey('u', new Date('2026-12-09T02:00:00Z').getTime())).toBe('ai:u:2026-12-08')
})

it('reads the default from env', () => {
  expect(dailyLimitFromEnv({})).toBe(100)
  expect(dailyLimitFromEnv({ AI_DAILY_LIMIT_PER_USER: '5' })).toBe(5)
  expect(dailyLimitFromEnv({ AI_DAILY_LIMIT_PER_USER: 'abc' })).toBe(100)
})
