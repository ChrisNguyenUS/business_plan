// Read-only data for the public DOL times page. Anon key: RLS returns published rows only.
import { cache } from 'react';
import { createClient } from '@supabase/supabase-js';
import { fromRow, SNAPSHOT_COLUMNS, type SnapshotRow } from './store';
import type { DolSnapshot } from './types';

export interface DolView { latest: DolSnapshot; history: DolSnapshot[]; previous: DolSnapshot | null }

export const getDolView = cache(async (): Promise<DolView | null> => {
  const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, { auth: { persistSession: false } });
  const { data, error } = await db.from('dol_processing_snapshots').select(SNAPSHOT_COLUMNS)
    .eq('status', 'published').order('perm_as_of', { ascending: true });
  if (error) throw new Error(`dol_processing_snapshots read failed: ${error.message}`);
  const history = ((data ?? []) as SnapshotRow[]).map(fromRow);
  if (!history.length) return null;
  return { latest: history.at(-1)!, history, previous: history.at(-2) ?? null };
});
