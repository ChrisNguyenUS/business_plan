// Load archived bulletin PDFs (YYYY-MM.pdf) into visa_bulletins / visa_bulletin_cutoffs.
// Dry run by default: parses everything and prints what it would write.
//
//   npx tsx scripts/visa-bulletin/backfill.ts ../../data/visa-bulletin/aila-pdf           # dry run
//   SUPABASE_SERVICE_ROLE_KEY=… NEXT_PUBLIC_SUPABASE_URL=… \
//   npx tsx scripts/visa-bulletin/backfill.ts ../../data/visa-bulletin/aila-pdf --write   # writes
//
// Months that already exist in the database are skipped unless --overwrite.
// --apply-corrections uses the CORRECTIONS list below (confirmed typos only).
// raw_source stays null for backfilled months (the PDFs live in data/, not in the DB).
import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { createClient } from '@supabase/supabase-js';
import { parseBulletin } from '../../src/lib/visa-bulletin/parse';
import { pdfToText } from '../../src/lib/visa-bulletin/pdf-text';
import { listBulletins, officialSourceUrl, saveBulletin } from '../../src/lib/visa-bulletin/store';

/**
 * Typos printed in the bulletin PDF. Each entry must be confirmed by a person
 * against the official bulletin on travel.state.gov before running --write.
 */
const CORRECTIONS: Record<string, Record<string, string>> = {
  // DFF employment, EB-2 Mexico prints "15UL24"; the rest of the EB-2 row
  // (ALL/PH) is 15JUL24. Owner to confirm on travel.state.gov.
  '2025-10': { '15UL24': '15JUL24' },
};

async function main() {
  const [dir, ...flags] = process.argv.slice(2);
  if (!dir) throw new Error('usage: backfill.ts <folder of YYYY-MM.pdf> [--write] [--overwrite]');
  const write = flags.includes('--write');
  const overwrite = flags.includes('--overwrite');
  // CORRECTIONS are used only once someone has confirmed them on travel.state.gov
  const applyCorrections = flags.includes('--apply-corrections');

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (write && (!url || !key)) throw new Error('--write needs NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY');
  const db = write ? createClient(url!, key!, { auth: { persistSession: false } }) : null;
  const existing = new Set(db ? (await listBulletins(db)).map((b) => b.month.slice(0, 7)) : []);

  const files = (await readdir(dir)).filter((f) => /^\d{4}-\d{2}\.pdf$/.test(f)).sort();
  const failed: string[] = [];
  let saved = 0;
  let skipped = 0;
  for (const f of files) {
    const k = f.slice(0, 7);
    const r = parseBulletin(await pdfToText(await readFile(join(dir, f))), { corrections: applyCorrections ? CORRECTIONS[k] : undefined });
    if (!r.ok || r.bulletin.month.slice(0, 7) !== k) {
      failed.push(`${k}: ${r.ok ? `text says ${r.bulletin.month}` : r.errors[0]}`);
      continue;
    }
    if (existing.has(k) && !overwrite) { skipped++; continue; }
    if (db) {
      await saveBulletin(db, {
        month: r.bulletin.month, cutoffs: r.bulletin.cutoffs, sourceUrl: officialSourceUrl(r.bulletin.month),
        rawSource: null, publish: true,
      });
    }
    saved++;
    process.stdout.write(`${write ? 'saved' : 'ok'} ${k} (${r.bulletin.cutoffs.length} cells)\n`);
  }
  console.log(`\n${write ? 'Saved' : 'Would save'} ${saved}, skipped ${skipped} existing, failed ${failed.length}:`);
  for (const x of failed) console.log(`  ${x}`);
  if (!write) console.log('\nDry run only. Add --write to save.');
}

main().catch((e) => { console.error(e); process.exit(1); });
