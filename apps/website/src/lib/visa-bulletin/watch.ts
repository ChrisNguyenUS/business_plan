// Daily watch (spec 2026-12-01 §7): read which chart USCIS designated per month,
// record it, and email the owner once when the next bulletin is out.
import type { Chart } from './categories';
import { addMonths } from './format';

export const USCIS_CHARTS_URL =
  'https://www.uscis.gov/green-card/green-card-processes-and-procedures/visa-availability-priority-dates/adjustment-of-status-filing-charts-from-the-visa-bulletin';

const MONTHS = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august',
  'september', 'october', 'november', 'december'];

export interface UscisChoice {
  month: string;
  family: Chart | null;
  employment: Chart | null;
}

function htmlToText(html: string): string {
  return html
    .replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;|&#160;/g, ' ')
    .replace(/&rsquo;|&#8217;/g, '’')
    .replace(/&amp;/g, '&')
    .replace(/\s+/g, ' ');
}

/** Every "you must/may use the … chart in the … Visa Bulletin for <Month> <Year>" sentence. */
export function parseUscisCharts(html: string): UscisChoice[] {
  const text = htmlToText(html);
  const re = new RegExp(
    `(family-sponsored|employment-based) preference categories, you (?:must|may) use the (Final Action Dates|Dates for Filing(?: Visa Applications)?) chart in the Department of State Visa Bulletin for (${MONTHS.join('|')}) (\\d{4})`,
    'gi',
  );
  const byMonth = new Map<string, UscisChoice>();
  for (const m of text.matchAll(re)) {
    const month = `${m[4]}-${String(MONTHS.indexOf(m[3].toLowerCase()) + 1).padStart(2, '0')}-01`;
    const chart: Chart = /final/i.test(m[2]) ? 'final_action' : 'dates_for_filing';
    const entry = byMonth.get(month) ?? { month, family: null, employment: null };
    if (/family/i.test(m[1])) entry.family = chart; else entry.employment = chart;
    byMonth.set(month, entry);
  }
  return [...byMonth.values()].sort((a, b) => a.month.localeCompare(b.month));
}

/**
 * A USCIS monthly archive page ("When to File … Preference Visas: August 2024"):
 * the chart is named in each section heading, e.g. "Dates for Filing for
 * Family-Sponsored Adjustment of Status Applications".
 */
export function parseUscisArchive(html: string, fallbackMonth?: string): UscisChoice | null {
  const text = htmlToText(html);
  const title = new RegExp(`Preference Visas:\\s*(${MONTHS.join('|')})\\s+(\\d{4})`, 'i').exec(text);
  const month = title
    ? `${title[2]}-${String(MONTHS.indexOf(title[1].toLowerCase()) + 1).padStart(2, '0')}-01`
    : fallbackMonth;
  if (!month) return null;
  // Headings across the years:
  //   "Dates for Filing for Family-Sponsored Adjustment of Status Applications" (2018→)
  //   "Final Action Dates for Employment-Based Adjustment of Status Applications"
  //   "Application Final Action Dates for Filing Family-Sponsored Preference Cases" (2015–2018)
  //   "Dates for Filing Family-Sponsored Visa Applications"
  const pick = (group: string): Chart | null => {
    const m = new RegExp(`((?:Application )?Final Action Dates|Dates for Filing(?: of)?(?: Visa)?(?: Applications)?)\\s+(?:for\\s+)?(?:Filing\\s+)?(?:of\\s+)?${group}`, 'i').exec(text);
    return m ? (/final/i.test(m[1]) ? 'final_action' : 'dates_for_filing') : null;
  };
  const family = pick('Family-Sponsored');
  const employment = pick('Employment-Based');
  return family && employment ? { month, family, employment } : null;
}

export interface WatchRow {
  month: string;
  status: 'draft' | 'published';
  uscis_family_chart: Chart | null;
  uscis_employment_chart: Chart | null;
  admin_notified_at: string | null;
}

export interface WatchPlan {
  /** exists=false → insert a draft row for that month */
  setCharts: Array<{ month: string; family: Chart | null; employment: Chart | null; exists: boolean }>;
  notify: { month: string; reason: 'uscis_announced' | 'reminder' } | null;
}

const REMINDER_DAYS = [12, 18];

/** Pure decision for one run. `today` is an ISO date (UTC). */
export function planWatch(today: string, found: UscisChoice[], rows: WatchRow[]): WatchPlan {
  const byMonth = new Map(rows.map((r) => [r.month, r]));
  const published = rows.filter((r) => r.status === 'published').map((r) => r.month).sort();
  const latest = published.at(-1) ?? null;

  const setCharts: WatchPlan['setCharts'] = [];
  for (const f of found) {
    const r = byMonth.get(f.month);
    if (r) {
      const family = f.family ?? r.uscis_family_chart;
      const employment = f.employment ?? r.uscis_employment_chart;
      if (family !== r.uscis_family_chart || employment !== r.uscis_employment_chart) {
        setCharts.push({ month: f.month, family, employment, exists: true });
      }
    } else if (!latest || f.month > latest) {
      setCharts.push({ month: f.month, family: f.family, employment: f.employment, exists: false });
    }
  }

  let notify: WatchPlan['notify'] = null;
  if (latest) {
    const next = addMonths(latest, 1);
    const nextRow = byMonth.get(next);
    const alreadyTold = Boolean(nextRow?.admin_notified_at);
    if (!alreadyTold && nextRow?.status !== 'published') {
      if (found.some((f) => f.month === next)) notify = { month: next, reason: 'uscis_announced' };
      // Bulletins come out mid-month for the following month: only remind about that one.
      else if (REMINDER_DAYS.includes(Number(today.slice(8, 10))) && next === addMonths(`${today.slice(0, 7)}-01`, 1)) {
        notify = { month: next, reason: 'reminder' };
      }
    }
  }
  return { setCharts, notify };
}
