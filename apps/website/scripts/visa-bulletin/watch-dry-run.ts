// What the daily cron would do right now, without writing or emailing.
//   npx tsx --env-file=.env.local scripts/visa-bulletin/watch-dry-run.ts
import { createClient } from '@supabase/supabase-js';
import { parseUscisCharts, planWatch, USCIS_CHARTS_URL, type WatchRow } from '../../src/lib/visa-bulletin/watch';

async function main() {
  const res = await fetch(USCIS_CHARTS_URL);
  console.log('USCIS page:', res.status);
  const found = res.ok ? parseUscisCharts(await res.text()) : [];
  console.log('USCIS chart choices:', found);
  const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, { auth: { persistSession: false } });
  const { data, error } = await db.from('visa_bulletins').select('month,status,uscis_family_chart,uscis_employment_chart,admin_notified_at');
  if (error) throw new Error(error.message);
  console.log('Plan:', JSON.stringify(planWatch(new Date().toISOString().slice(0, 10), found, (data ?? []) as WatchRow[]), null, 2));
  console.log('(anon read: draft rows are not visible here, so a draft that already exists may show as a new insert)');
}

main().catch((e) => { console.error(e); process.exit(1); });
