// Read-only data for the public Visa Bulletin pages. Anon key, no session:
// RLS returns published bulletins only.
import { cache } from 'react';
import { createClient } from '@supabase/supabase-js';
import type { Cutoff } from './categories';
import { fromRows, type BulletinRow, type CutoffRow } from './store';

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

/**
 * One published month (or the latest when `month` is null) with the month before it.
 * Two round trips: every published bulletin row (months come from it too), then the
 * cut-offs of the up-to-three bulletins the page needs in one query. Wrapped in
 * React cache() so generateMetadata and the page share one fetch per render.
 */
export const getBulletinView = cache(async (month: string | null): Promise<BulletinView | null> => {
  const db = publicClient();
  const { data, error } = await db.from('visa_bulletins').select(COLUMNS)
    .eq('status', 'published').order('month', { ascending: true });
  if (error) throw new Error(`visa_bulletins read failed: ${error.message}`);
  const rows = (data ?? []) as BulletinRow[];
  const months = rows.map((r) => r.month);

  const target = month ?? months.at(-1);
  const idx = target ? months.indexOf(target) : -1;
  if (idx < 0) return null;
  const bulletin = rows[idx];
  const prevRow = idx > 0 ? rows[idx - 1] : null;
  const latestRow = rows.at(-1)!;

  const ids = [...new Set([bulletin.id, latestRow.id, ...(prevRow ? [prevRow.id] : [])])];
  const cut = await db.from('visa_bulletin_cutoffs')
    .select('bulletin_id,chart,category,country,kind,cutoff_date').in('bulletin_id', ids);
  if (cut.error) throw new Error(`visa_bulletin_cutoffs read failed: ${cut.error.message}`);
  const all = (cut.data ?? []) as CutoffRow[];
  const of = (id: string) => fromRows(all.filter((r) => r.bulletin_id === id));

  const cutoffs = of(bulletin.id);
  return {
    bulletin,
    cutoffs,
    previous: prevRow ? { month: prevRow.month, cutoffs: of(prevRow.id) } : null,
    months,
    latest: { bulletin: latestRow, cutoffs: latestRow.id === bulletin.id ? cutoffs : of(latestRow.id) },
  };
});
