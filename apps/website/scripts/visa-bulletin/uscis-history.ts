// Backfill which chart USCIS designated for adjustment of status, month by month,
// from the USCIS archive pages linked on its "Adjustment of Status Filing Charts"
// page. Dry run by default; --write saves to visa_bulletins (service role).
//
//   npx tsx --env-file=.env.local scripts/visa-bulletin/uscis-history.ts            # dry run
//   npx tsx --env-file=.env.local scripts/visa-bulletin/uscis-history.ts --write
import { createClient } from '@supabase/supabase-js';
import { parseUscisArchive, parseUscisCharts, USCIS_CHARTS_URL, type UscisChoice } from '../../src/lib/visa-bulletin/watch';

const MONTHS = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august',
  'september', 'october', 'november', 'december'];
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function main() {
  const write = process.argv.includes('--write');
  const index = await (await fetch(USCIS_CHARTS_URL)).text();

  // <a href="/green-card/...-108">January 2025</a>
  const links = new Map<string, string>();
  for (const m of index.matchAll(/href="(\/green-card\/[^"]+)"[^>]*>\s*(January|February|March|April|May|June|July|August|September|October|November|December)(?:&nbsp;|\s)+(\d{4})\s*</gi)) {
    const month = `${m[3]}-${String(MONTHS.indexOf(m[2].toLowerCase()) + 1).padStart(2, '0')}-01`;
    links.set(month, `https://www.uscis.gov${m[1]}`);
  }
  console.log(`archive links: ${links.size}`);

  const found = new Map<string, UscisChoice>();
  for (const c of parseUscisCharts(index)) found.set(c.month, c);
  for (const [month, url] of [...links].sort()) {
    const res = await fetch(url);
    await sleep(800);
    if (!res.ok) { console.log(`${month}: HTTP ${res.status}`); continue; }
    const page = await res.text();
    const own = parseUscisArchive(page, month) ?? parseUscisCharts(page).find((c) => c.month === month);
    if (own && own.month !== month) { console.log(`${month}: page says ${own.month}, skipped`); continue; }
    if (own && own.family && own.employment) found.set(month, own);
    else console.log(`${month}: could not read both charts (${url})`);
  }

  const rows = [...found.values()].sort((a, b) => a.month.localeCompare(b.month));
  for (const r of rows) console.log(`${r.month.slice(0, 7)}  family=${r.family}  employment=${r.employment}`);
  console.log(`\n${rows.length} months read`);

  if (!write) { console.log('Dry run only. Add --write to save.'); return; }
  const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, { auth: { persistSession: false } });
  let saved = 0;
  for (const r of rows) {
    const { data, error } = await db.from('visa_bulletins')
      .update({ uscis_family_chart: r.family, uscis_employment_chart: r.employment })
      .eq('month', r.month).select('month');
    if (error) console.log(`${r.month}: ${error.message}`);
    else saved += data?.length ?? 0;
  }
  console.log(`saved ${saved} months`);
}

main().catch((e) => { console.error(e); process.exit(1); });
