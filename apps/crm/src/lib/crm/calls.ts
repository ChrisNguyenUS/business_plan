// apps/crm/src/lib/crm/calls.ts
// Phone calls per customer, counted from the conversations staff logged with channel 'call'.
import { talked } from './log-stage'
import type { Channel, Outcome } from './stages'

export type CallStats = { total: number; /** Calls the customer picked up. */ reached: number }

export const CALL_STATUSES = ['reached', 'missed', 'never'] as const
export type CallStatus = (typeof CALL_STATUSES)[number]
export const isCallStatus = (x: unknown): x is CallStatus => (CALL_STATUSES as readonly unknown[]).includes(x)

export function callStats(interactions: readonly { channel: Channel; outcome: Outcome }[]): CallStats {
  const calls = interactions.filter((i) => i.channel === 'call')
  return { total: calls.length, reached: calls.filter((i) => talked(i.outcome)).length }
}

/** One answered call is enough to be 'reached'. */
export function callStatus(s: CallStats | undefined): CallStatus {
  if (!s || s.total === 0) return 'never'
  return s.reached > 0 ? 'reached' : 'missed'
}
