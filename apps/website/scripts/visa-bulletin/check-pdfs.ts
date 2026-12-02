// Dry run: parse every bulletin PDF in a folder and report which ones fail.
// Writes nothing. Usage (from apps/website):
//   npx tsx scripts/visa-bulletin/check-pdfs.ts ../../data/visa-bulletin/aila-pdf
import { readdir } from 'node:fs/promises';
import { join } from 'node:path';
import { parseBulletin } from '../../src/lib/visa-bulletin/parse';
import { pdfToText } from '../../src/lib/visa-bulletin/pdf-text';
import { readFile } from 'node:fs/promises';

async function main() {
  const dir = process.argv[2];
  if (!dir) throw new Error('usage: check-pdfs.ts <folder of YYYY-MM.pdf>');
  const files = (await readdir(dir)).filter((f) => /^\d{4}-\d{2}\.pdf$/.test(f)).sort();
  let ok = 0;
  const layouts = new Map<string, string[]>();
  // previous month's cells, to flag jumps that hint at a shifted row/column
  let prev: Map<string, string> | null = null;
  let prevKey = '';
  const jumps: string[] = [];
  for (const f of files) {
    const key = f.slice(0, 7);
    const r = parseBulletin(await pdfToText(await readFile(join(dir, f))));
    if (!r.ok) { console.log(`FAIL ${key}: ${r.errors.slice(0, 3).join(' | ')}`); continue; }
    if (r.bulletin.month.slice(0, 7) !== key) { console.log(`FAIL ${key}: text says ${r.bulletin.month}`); continue; }
    ok++;
    const cells = new Map(r.bulletin.cutoffs.filter((c) => c.kind === 'date').map((c) => [`${c.chart}|${c.category}|${c.country}`, c.cutoffDate!]));
    if (prev) {
      for (const [k, v] of cells) {
        const p = prev.get(k);
        if (!p) continue;
        const years = (Date.parse(v) - Date.parse(p)) / 3.15576e10;
        if (Math.abs(years) >= 4) jumps.push(`${prevKey}→${key} ${k}: ${p} → ${v}`);
      }
    }
    prev = cells; prevKey = key;
    const sig = (['final_action', 'dates_for_filing'] as const).map((chart) => {
      const rows = new Set(r.bulletin.cutoffs.filter((c) => c.chart === chart && !c.category.startsWith('F')).map((c) => c.category));
      const cols = new Set(r.bulletin.cutoffs.filter((c) => c.chart === chart && c.category === 'EB1').map((c) => c.country));
      return `${rows.size}r×${cols.size}c`;
    }).join(' / ');
    layouts.set(sig, [...(layouts.get(sig) ?? []), key]);
  }
  console.log(`\n${ok}/${files.length} parsed`);
  for (const [sig, keys] of layouts) console.log(`  EB ${sig}: ${keys.length} (${keys[0]} … ${keys.at(-1)})`);
  console.log(`\nmonth-to-month jumps of 4+ years (check against the official bulletin): ${jumps.length}`);
  for (const j of jumps) console.log(`  ${j}`);
}

main().catch((e) => { console.error(e); process.exit(1); });
