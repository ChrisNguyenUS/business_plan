// Database access for the Visa Bulletin tables (website_04). Takes a Supabase
// client so the same code serves the admin (user session, RLS = admin) and the
// backfill script (service role).
import type { SupabaseClient } from '@supabase/supabase-js';
import type { Chart, Cutoff } from './categories';

export const VISA_BULLETIN_TAG = 'visa-bulletin';

export interface CutoffRow {
  bulletin_id: string;
  chart: Cutoff['chart'];
  category: Cutoff['category'];
  country: Cutoff['country'];
  kind: Cutoff['kind'];
  cutoff_date: string | null;
}

export interface BulletinRow {
  id: string;
  month: string;
  status: 'draft' | 'published';
  source_url: string | null;
  uscis_family_chart: Chart | null;
  uscis_employment_chart: Chart | null;
  published_at: string | null;
  updated_at: string;
}

export function toRows(bulletinId: string, cutoffs: Cutoff[]): CutoffRow[] {
  return cutoffs.map((c) => ({
    bulletin_id: bulletinId, chart: c.chart, category: c.category, country: c.country, kind: c.kind, cutoff_date: c.cutoffDate,
  }));
}

export function fromRows(rows: CutoffRow[]): Cutoff[] {
  return rows.map((r) => ({ chart: r.chart, category: r.category, country: r.country, kind: r.kind, cutoffDate: r.cutoff_date }));
}

const MONTH_NAMES = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august',
  'september', 'october', 'november', 'december'];

/** travel.state.gov files bulletins by fiscal year (October starts the next one). */
export function officialSourceUrl(month: string): string {
  const [y, m] = month.split('-').map(Number);
  const fy = m >= 10 ? y + 1 : y;
  return `https://travel.state.gov/content/travel/en/legal/visa-law0/visa-bulletin/${fy}/visa-bulletin-for-${MONTH_NAMES[m - 1]}-${y}.html`;
}

const BULLETIN_COLUMNS = 'id,month,status,source_url,uscis_family_chart,uscis_employment_chart,published_at,updated_at';

export async function listBulletins(db: SupabaseClient): Promise<BulletinRow[]> {
  const { data, error } = await db.from('visa_bulletins').select(BULLETIN_COLUMNS).order('month', { ascending: false });
  if (error) throw new Error(error.message);
  return (data ?? []) as BulletinRow[];
}

/** Latest published bulletin strictly before `month` (for the "changes" preview). */
export async function getPreviousPublished(db: SupabaseClient, month: string): Promise<{ bulletin: BulletinRow; cutoffs: Cutoff[] } | null> {
  const { data, error } = await db.from('visa_bulletins').select(BULLETIN_COLUMNS)
    .eq('status', 'published').lt('month', month).order('month', { ascending: false }).limit(1);
  if (error) throw new Error(error.message);
  const bulletin = (data?.[0] ?? null) as BulletinRow | null;
  if (!bulletin) return null;
  return { bulletin, cutoffs: await getCutoffs(db, bulletin.id) };
}

export async function getCutoffs(db: SupabaseClient, bulletinId: string): Promise<Cutoff[]> {
  const { data, error } = await db.from('visa_bulletin_cutoffs')
    .select('bulletin_id,chart,category,country,kind,cutoff_date').eq('bulletin_id', bulletinId);
  if (error) throw new Error(error.message);
  return fromRows((data ?? []) as CutoffRow[]);
}

export interface SaveInput {
  month: string;
  cutoffs: Cutoff[];
  sourceUrl: string;
  rawSource: string | null;
  uscisFamilyChart?: Chart | null;
  uscisEmploymentChart?: Chart | null;
  publish: boolean;
}

/**
 * Upserts one month. Order keeps a failed save invisible to the public:
 * bulletin row as draft → replace cutoffs → publish last.
 */
export async function saveBulletin(db: SupabaseClient, input: SaveInput): Promise<string> {
  const row: Record<string, unknown> = {
    month: input.month, status: 'draft', source_url: input.sourceUrl, raw_source: input.rawSource,
  };
  if (input.uscisFamilyChart !== undefined) row.uscis_family_chart = input.uscisFamilyChart;
  if (input.uscisEmploymentChart !== undefined) row.uscis_employment_chart = input.uscisEmploymentChart;

  const { data, error } = await db.from('visa_bulletins').upsert(row, { onConflict: 'month' }).select('id').single();
  if (error || !data) throw new Error(error?.message ?? 'could not save bulletin');
  const id = (data as { id: string }).id;

  const del = await db.from('visa_bulletin_cutoffs').delete().eq('bulletin_id', id);
  if (del.error) throw new Error(del.error.message);
  const ins = await db.from('visa_bulletin_cutoffs').insert(toRows(id, input.cutoffs));
  if (ins.error) throw new Error(ins.error.message);

  if (input.publish) {
    const pub = await db.from('visa_bulletins').update({ status: 'published' }).eq('id', id);
    if (pub.error) throw new Error(pub.error.message);
  }
  return id;
}

export async function setUscisCharts(db: SupabaseClient, month: string, family: Chart | null, employment: Chart | null): Promise<void> {
  const { error } = await db.from('visa_bulletins')
    .update({ uscis_family_chart: family, uscis_employment_chart: employment }).eq('month', month);
  if (error) throw new Error(error.message);
}
