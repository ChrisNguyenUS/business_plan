// Shared types for the DOL processing times tool (spec 2026-12-02 §4.2).
export type PwdQueue = 'PERM' | 'H-1B' | 'H-2B' | 'CW-1';
export const PWD_QUEUES: PwdQueue[] = ['PERM', 'H-1B', 'H-2B', 'CW-1'];
export type Ym = string; // 'YYYY-MM'
export interface PwdQueueRow { queue: PwdQueue; oews: Ym | null; nonOews: Ym | null }
export interface BacklogRow { month: Ym; remaining: number }
export interface DolSnapshot {
  pwdAsOf: string;   // 'YYYY-MM-DD'
  permAsOf: string;  // 'YYYY-MM-DD'
  permDays: { d30: number; d90: number; d180: number };
  pwdQueues: PwdQueueRow[];                       // always contains PERM
  pwdReviews: { redeterminations: Partial<Record<PwdQueue, Ym>>; centerDirector: Partial<Record<PwdQueue, Ym>> };
  pwdBacklog: Partial<Record<PwdQueue, BacklogRow[]>>; // always contains PERM
}
export type ParseResult = { ok: true; snapshot: DolSnapshot } | { ok: false; errors: string[] };
