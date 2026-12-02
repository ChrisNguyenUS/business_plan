// One (chart, category, country) cut-off across all published months.
// Takes any Supabase client; RLS limits it to published bulletins.
import type { SupabaseClient } from '@supabase/supabase-js';
import type { Category, Chart, Country, CutoffKind } from './categories';
import type { SeriesPoint } from './history';

interface Row {
  kind: CutoffKind;
  cutoff_date: string | null;
  visa_bulletins: { month: string; status: string } | { month: string; status: string }[];
}

export async function fetchSeries(db: SupabaseClient, chart: Chart, category: Category, country: Country): Promise<SeriesPoint[]> {
  const { data, error } = await db
    .from('visa_bulletin_cutoffs')
    .select('kind,cutoff_date,visa_bulletins!inner(month,status)')
    .eq('chart', chart)
    .eq('category', category)
    .eq('country', country)
    .eq('visa_bulletins.status', 'published');
  if (error) throw new Error(error.message);
  return ((data ?? []) as unknown as Row[])
    .map((r) => {
      const b = Array.isArray(r.visa_bulletins) ? r.visa_bulletins[0] : r.visa_bulletins;
      return { month: b.month, kind: r.kind, cutoffDate: r.cutoff_date };
    })
    .sort((a, b) => a.month.localeCompare(b.month));
}
