// Cell-by-cell changes between two bulletins (admin preview + "changes this month").
import type { Cutoff } from './categories';
import { toBulletinCode, daysBetween } from './format';
import type { Direction } from './history';

export interface CutoffChange {
  chart: Cutoff['chart'];
  category: Cutoff['category'];
  country: Cutoff['country'];
  direction: Direction | 'added' | 'removed';
  /** bulletin notation: "C", "U" or "22MAR08"; null when the cell is new/gone */
  from: string | null;
  to: string | null;
  days: number | null;
}

const key = (c: Cutoff) => `${c.chart}|${c.category}|${c.country}`;
const code = (c: Cutoff) => (c.kind === 'current' ? 'C' : c.kind === 'unavailable' ? 'U' : toBulletinCode(c.cutoffDate!));

export function diffCutoffs(prev: Cutoff[], next: Cutoff[]): CutoffChange[] {
  const before = new Map(prev.map((c) => [key(c), c]));
  const after = new Map(next.map((c) => [key(c), c]));
  const out: CutoffChange[] = [];
  for (const [k, n] of after) {
    const p = before.get(k);
    const base = { chart: n.chart, category: n.category, country: n.country };
    if (!p) { out.push({ ...base, direction: 'added', from: null, to: code(n), days: null }); continue; }
    if (code(p) === code(n)) continue;
    if (p.kind === 'date' && n.kind === 'date') {
      const days = daysBetween(p.cutoffDate!, n.cutoffDate!);
      out.push({ ...base, direction: days > 0 ? 'forward' : 'backward', from: code(p), to: code(n), days });
      continue;
    }
    const direction: Direction =
      n.kind === 'current' ? 'to_current'
        : n.kind === 'unavailable' ? 'to_unavailable'
          : p.kind === 'current' ? 'from_current' : 'from_unavailable';
    out.push({ ...base, direction, from: code(p), to: code(n), days: null });
  }
  for (const [k, p] of before) {
    if (!after.has(k)) out.push({ chart: p.chart, category: p.category, country: p.country, direction: 'removed', from: code(p), to: null, days: null });
  }
  return out;
}
