// Changes between two DOL snapshots (admin preview + "Thay đổi tháng này").
import { PWD_QUEUES, type DolSnapshot, type PwdQueue, type Ym } from './types';

export type DolChangeKey = 'perm.d30' | 'perm.d90' | 'perm.d180' | `pwd.${PwdQueue}.oews` | `pwd.${PwdQueue}.nonOews`;
export interface DolChange { key: DolChangeKey; from: number | Ym | null; to: number | Ym | null }

export function diffSnapshots(prev: DolSnapshot, next: DolSnapshot): DolChange[] {
  const out: DolChange[] = [];
  for (const k of ['d30', 'd90', 'd180'] as const) {
    if (prev.permDays[k] !== next.permDays[k]) out.push({ key: `perm.${k}`, from: prev.permDays[k], to: next.permDays[k] });
  }
  for (const q of PWD_QUEUES) {
    const a = prev.pwdQueues.find((r) => r.queue === q);
    const b = next.pwdQueues.find((r) => r.queue === q);
    for (const col of ['oews', 'nonOews'] as const) {
      const from = a?.[col] ?? null;
      const to = b?.[col] ?? null;
      if (from !== to) out.push({ key: `pwd.${q}.${col}`, from, to });
    }
  }
  return out;
}
