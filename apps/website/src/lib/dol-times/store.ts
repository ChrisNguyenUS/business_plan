// Database access for dol_processing_snapshots (website_05). Takes a Supabase client so the
// admin (user session, RLS = admin) and the cron (service role) share it.
import type { SupabaseClient } from '@supabase/supabase-js';
import type { DolSnapshot } from './types';

export interface SnapshotRow {
  id: string; pwd_as_of: string; perm_as_of: string;
  perm_days_30: number; perm_days_90: number; perm_days_180: number;
  pwd_queues: DolSnapshot['pwdQueues']; pwd_reviews: DolSnapshot['pwdReviews']; pwd_backlog: DolSnapshot['pwdBacklog'];
  status: 'draft' | 'published'; published_at: string | null; updated_at: string;
}

export const SNAPSHOT_COLUMNS =
  'id,pwd_as_of,perm_as_of,perm_days_30,perm_days_90,perm_days_180,pwd_queues,pwd_reviews,pwd_backlog,status,published_at,updated_at';

export function toInsert(s: DolSnapshot, raw: string, status: 'draft' | 'published') {
  return {
    pwd_as_of: s.pwdAsOf, perm_as_of: s.permAsOf,
    perm_days_30: s.permDays.d30, perm_days_90: s.permDays.d90, perm_days_180: s.permDays.d180,
    pwd_queues: s.pwdQueues, pwd_reviews: s.pwdReviews, pwd_backlog: s.pwdBacklog,
    raw_source: raw, status,
  };
}

export function fromRow(r: SnapshotRow): DolSnapshot {
  return {
    pwdAsOf: r.pwd_as_of, permAsOf: r.perm_as_of,
    permDays: { d30: r.perm_days_30, d90: r.perm_days_90, d180: r.perm_days_180 },
    pwdQueues: r.pwd_queues, pwdReviews: r.pwd_reviews, pwdBacklog: r.pwd_backlog,
  };
}

export async function listSnapshots(db: SupabaseClient): Promise<SnapshotRow[]> {
  const { data, error } = await db.from('dol_processing_snapshots').select(SNAPSHOT_COLUMNS).order('perm_as_of', { ascending: false });
  if (error) throw new Error(error.message);
  return (data ?? []) as SnapshotRow[];
}

export async function getLatestPublished(db: SupabaseClient): Promise<SnapshotRow | null> {
  const { data, error } = await db.from('dol_processing_snapshots').select(SNAPSHOT_COLUMNS)
    .eq('status', 'published').order('perm_as_of', { ascending: false }).limit(1);
  if (error) throw new Error(error.message);
  return ((data ?? [])[0] as SnapshotRow | undefined) ?? null;
}

export async function publishSnapshot(db: SupabaseClient, s: DolSnapshot, raw: string): Promise<void> {
  const { error } = await db.from('dol_processing_snapshots')
    .upsert(toInsert(s, raw, 'published'), { onConflict: 'perm_as_of' });
  if (error) throw new Error(error.message);
}
