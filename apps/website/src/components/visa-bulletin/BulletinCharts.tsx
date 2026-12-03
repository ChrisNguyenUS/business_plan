'use client';

import { useState } from 'react';
import { ArrowDown, ArrowUp, Check, X } from 'lucide-react';
import type { Locale } from '@/lib/i18n/config';
import {
  CATEGORY_LABELS, COUNTRY_LABELS, COUNTRY_ORDER, EMPLOYMENT_BASE_ROWS, FAMILY_ROWS,
  type Category, type Chart, type Country, type Cutoff, type Group,
} from '@/lib/visa-bulletin/categories';
import { VB_COPY } from '@/lib/visa-bulletin/copy';
import { formatTableDate, toBulletinCode } from '@/lib/visa-bulletin/format';

interface Props {
  locale: Locale;
  cutoffs: Cutoff[];
  previous: Cutoff[] | null;
  uscisFamily: Chart | null;
  uscisEmployment: Chart | null;
}

const CHARTS: Chart[] = ['dates_for_filing', 'final_action'];
const ROW_ORDER: Category[] = [
  ...FAMILY_ROWS, ...EMPLOYMENT_BASE_ROWS,
  'EB5_UNRESERVED', 'EB5_UNRESERVED_RC', 'EB5_RURAL', 'EB5_HIGH_UNEMP', 'EB5_INFRA', 'EB5_NRC', 'EB5_RC',
];

const keyOf = (c: Pick<Cutoff, 'chart' | 'category' | 'country'>) => `${c.chart}|${c.category}|${c.country}`;

function movement(cur: Cutoff, prev: Cutoff | undefined): 'up' | 'down' | null {
  if (!prev) return null;
  if (cur.kind === 'date' && prev.kind === 'date') {
    return cur.cutoffDate! > prev.cutoffDate! ? 'up' : cur.cutoffDate! < prev.cutoffDate! ? 'down' : null;
  }
  if (cur.kind === prev.kind) return null;
  if (cur.kind === 'current') return 'up';
  if (prev.kind === 'current' || cur.kind === 'unavailable') return 'down';
  return 'up';
}

export default function BulletinCharts({ locale, cutoffs, previous, uscisFamily, uscisEmployment }: Props) {
  const c = VB_COPY[locale];
  // Open on the chart USCIS designated that month: Dates for Filing only when every
  // group used it; any Final Action designation (or none on file) opens Final Action.
  const [chart, setChart] = useState<Chart>(
    uscisFamily === 'dates_for_filing' && uscisEmployment === 'dates_for_filing' ? 'dates_for_filing' : 'final_action',
  );
  const hasVn = cutoffs.some((x) => x.country === 'VN');
  const [column, setColumn] = useState<Country>(locale === 'vi' && hasVn ? 'VN' : 'ALL');
  const prevMap = new Map((previous ?? []).map((p) => [keyOf(p), p]));
  const usedCountries = COUNTRY_ORDER.filter((k) => cutoffs.some((x) => x.country === k));
  const countryName = (k: Country) => (k === 'ALL' ? c.allAreas(hasVn) : COUNTRY_LABELS[k][locale]);

  function Cell({ cell }: { cell: Cutoff }) {
    const move = movement(cell, prevMap.get(keyOf(cell)));
    const value = cell.kind === 'current'
      ? <abbr title={c.currentHelp} className="font-semibold no-underline decoration-dotted underline-offset-4 [text-decoration-line:underline]">C</abbr>
      : cell.kind === 'unavailable'
        ? <abbr title={c.unavailableHelp} className="font-semibold text-red-700 decoration-dotted underline-offset-4 [text-decoration-line:underline]">U</abbr>
        : <time dateTime={cell.cutoffDate!} title={toBulletinCode(cell.cutoffDate!)}>{formatTableDate(cell.cutoffDate!, locale)}</time>;
    return (
      <span className="inline-flex items-center gap-1">
        {value}
        {move === 'up' ? <ArrowUp className="h-3.5 w-3.5 shrink-0 text-primary" aria-label={c.changedUp} />
          : move === 'down' ? <ArrowDown className="h-3.5 w-3.5 shrink-0 text-red-600" aria-label={c.changedDown} />
            : <span className="w-3.5 shrink-0" aria-hidden />}
      </span>
    );
  }

  function GroupTable({ chartId, group }: { chartId: Chart; group: Group }) {
    const rows = cutoffs.filter((x) => x.chart === chartId && (group === 'family') === x.category.startsWith('F'));
    if (rows.length === 0) return null;
    const countries = COUNTRY_ORDER.filter((k) => rows.some((x) => x.country === k));
    const categories = ROW_ORDER.filter((k) => rows.some((x) => x.category === k));
    const shown = countries.includes(column) ? column : 'ALL';
    const colCls = (k: Country) => (k === shown ? 'table-cell' : 'hidden md:table-cell');
    return (
      <table className="w-full border-separate border-spacing-0 text-left">
        <caption className="pb-3 pt-8 text-left text-lg font-semibold text-charcoal">
          {group === 'family' ? c.family : c.employment}
        </caption>
        <thead>
          <tr className="text-xs font-medium text-muted-foreground">
            <th scope="col" className="sticky top-32 lg:top-36 z-[1] bg-surface px-4 py-3 font-medium first:rounded-l-xl">{c.category}</th>
            {countries.map((k) => (
              <th key={k} scope="col" className={`${colCls(k)} sticky top-32 lg:top-36 z-[1] bg-surface px-3 py-3 text-right font-medium last:rounded-r-xl`}>
                {countryName(k)}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {categories.map((cat) => (
            <tr key={cat} className="group">
              <th scope="row" className="border-b border-border/70 px-4 py-3.5 align-top font-normal group-last:border-b-0">
                <span className="block font-semibold text-charcoal">{CATEGORY_LABELS[cat].code}</span>
                <span className="block text-sm text-muted-foreground">{CATEGORY_LABELS[cat][locale]}</span>
              </th>
              {countries.map((k) => {
                const cell = rows.find((x) => x.category === cat && x.country === k);
                return (
                  <td key={k} className={`${colCls(k)} border-b border-border/70 px-3 py-3.5 text-right align-top text-[15px] text-charcoal [font-family:var(--font-vb-mono),ui-monospace,monospace] tabular-nums group-last:border-b-0`}>
                    {cell ? <Cell cell={cell} /> : '—'}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    );
  }

  const uses = (chartId: Chart, which: Chart | null) => which === chartId;

  return (
    <section aria-labelledby="vb-charts" className="mt-10">
      <h2 id="vb-charts" className="sr-only">{c.charts.final_action} / {c.charts.dates_for_filing}</h2>

      <div role="tablist" aria-label={c.whichChart} className="grid grid-cols-2 gap-2 sm:max-w-xl">
        {CHARTS.map((id) => {
          const selected = chart === id;
          return (
            <button
              key={id}
              type="button"
              role="tab"
              id={`vb-tab-${id}`}
              aria-selected={selected}
              aria-controls={`vb-panel-${id}`}
              onClick={() => setChart(id)}
              className={`rounded-2xl px-4 py-3 text-left transition-[background-color,color,transform] duration-150 ease-out active:scale-[0.98] focus-visible:outline-2 focus-visible:outline-primary ${selected ? 'bg-primary text-white shadow-[0_6px_18px_hsl(var(--primary)/0.25)]' : 'bg-surface text-charcoal hover:bg-teal-light'}`}
            >
              <span className="block text-sm font-semibold">{c.charts[id]}</span>
              <span className="mt-2 flex flex-wrap gap-1.5 text-xs">
                {([['family', uscisFamily], ['employment', uscisEmployment]] as const).map(([g, which]) => {
                  const on = uses(id, which);
                  return (
                    <span key={g} className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 ${on ? (selected ? 'bg-white text-primary' : 'bg-teal-light text-primary') : selected ? 'text-white/70' : 'text-muted-foreground'}`}>
                      {on ? <Check className="h-3 w-3" aria-hidden /> : <X className="h-3 w-3" aria-hidden />}
                      {g === 'family' ? c.family : c.employment}
                    </span>
                  );
                })}
              </span>
            </button>
          );
        })}
      </div>
      <p className="mt-3 text-sm text-muted-foreground">{c.chartHelp[chart]}</p>

      {usedCountries.length > 1 && (
        <label className="mt-6 flex items-center gap-2 text-sm md:hidden">
          <span className="text-muted-foreground">{c.showColumn}</span>
          <select value={column} onChange={(e) => setColumn(e.target.value as Country)}
            className="rounded-lg border border-border bg-white px-2 py-1.5 text-charcoal">
            {usedCountries.map((k) => <option key={k} value={k}>{countryName(k)}</option>)}
          </select>
        </label>
      )}

      {CHARTS.map((id) => (
        <div key={id} role="tabpanel" id={`vb-panel-${id}`} aria-labelledby={`vb-tab-${id}`} hidden={chart !== id}>
          <GroupTable chartId={id} group="family" />
          <GroupTable chartId={id} group="employment" />
        </div>
      ))}
    </section>
  );
}
