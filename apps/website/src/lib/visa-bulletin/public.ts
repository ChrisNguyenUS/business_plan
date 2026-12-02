// Read-only data for the public Visa Bulletin pages. Anon key, no session:
// RLS returns published bulletins only.
import { createClient } from '@supabase/supabase-js';
import type { Cutoff } from './categories';
import { getCutoffs, type BulletinRow } from './store';

function publicClient() {
  return createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
    auth: { persistSession: false },
  });
}

const COLUMNS = 'id,month,status,source_url,uscis_family_chart,uscis_employment_chart,published_at,updated_at';

/** Published months, oldest first ("2026-12-01"). */
export async function listPublishedMonths(): Promise<string[]> {
  const { data, error } = await publicClient().from('visa_bulletins').select('month')
    .eq('status', 'published').order('month', { ascending: true });
  if (error) throw new Error(`visa_bulletins list failed: ${error.message}`);
  return (data ?? []).map((r) => (r as { month: string }).month);
}

export interface BulletinView {
  bulletin: BulletinRow;
  cutoffs: Cutoff[];
  previous: { month: string; cutoffs: Cutoff[] } | null;
  months: string[];
  /** The newest published bulletin (same as `bulletin` on the main page); the checker always uses it. */
  latest: { bulletin: BulletinRow; cutoffs: Cutoff[] };
}

/** One published month (or the latest when `month` is null) with the month before it. */
export async function getBulletinView(month: string | null): Promise<BulletinView | null> {
  const db = publicClient();
  const months = await listPublishedMonths();
  const target = month ?? months.at(-1);
  if (!target || !months.includes(target)) return null;
  const idx = months.indexOf(target);
  const prevMonth = idx > 0 ? months[idx - 1] : null;

  const latestMonth = months.at(-1)!;
  const wanted = [...new Set([target, latestMonth, ...(prevMonth ? [prevMonth] : [])])];
  const { data, error } = await db.from('visa_bulletins').select(COLUMNS).in('month', wanted);
  if (error) throw new Error(`visa_bulletins read failed: ${error.message}`);
  const rows = (data ?? []) as BulletinRow[];
  const bulletin = rows.find((r) => r.month === target);
  if (!bulletin) return null;
  const prevRow = prevMonth ? rows.find((r) => r.month === prevMonth) ?? null : null;

  const latestRow = rows.find((r) => r.month === latestMonth) ?? bulletin;

  const [cutoffs, prevCutoffs, latestCutoffs] = await Promise.all([
    getCutoffs(db, bulletin.id),
    prevRow ? getCutoffs(db, prevRow.id) : Promise.resolve(null),
    latestRow.id === bulletin.id ? Promise.resolve(null) : getCutoffs(db, latestRow.id),
  ]);
  return {
    bulletin,
    cutoffs,
    previous: prevRow && prevCutoffs ? { month: prevRow.month, cutoffs: prevCutoffs } : null,
    months,
    latest: { bulletin: latestRow, cutoffs: latestCutoffs ?? cutoffs },
  };
}
