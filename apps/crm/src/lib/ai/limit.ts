// Per-instance daily cap on AI calls per staff user. Same idea as the website's
// memory limiter (copied, not imported across apps). A serverless instance
// starts empty, so this is a soft guard against runaway use, not a hard quota.

const DEFAULT_MAX = 100

export function dailyLimitFromEnv(env: Record<string, string | undefined> = process.env): number {
  const n = Number(env.AI_DAILY_LIMIT_PER_USER)
  return Number.isInteger(n) && n > 0 ? n : DEFAULT_MAX
}

export function aiDayKey(userId: string, nowMs: number): string {
  const day = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Chicago',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date(nowMs))
  return `ai:${userId}:${day}`
}

export function memoryDailyLimiter(max: number = dailyLimitFromEnv(), now: () => number = () => Date.now()) {
  const counts = new Map<string, number>()
  return {
    allow(userId: string): boolean {
      const key = aiDayKey(userId, now())
      if (counts.size > 5_000) {
        const today = key.slice(key.lastIndexOf(':') + 1)
        for (const k of counts.keys()) if (!k.endsWith(today)) counts.delete(k)
      }
      const n = counts.get(key) ?? 0
      if (n >= max) return false
      counts.set(key, n + 1)
      return true
    },
  }
}

export type DailyLimiter = ReturnType<typeof memoryDailyLimiter>
