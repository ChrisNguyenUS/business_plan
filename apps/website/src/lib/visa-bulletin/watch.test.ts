import { describe, expect, it } from 'vitest';
import { parseUscisArchive, parseUscisCharts, planWatch, type WatchRow } from './watch';

// Shape of the USCIS "Adjustment of Status Filing Charts from the Visa Bulletin" page.
const USCIS_HTML = `
<h2>Current Month&rsquo;s Adjustment of Status Filing Charts</h2>
<p><strong>For Family-Sponsored Filings:</strong></p>
<p>For all family-sponsored preference categories, you must use the <strong>Dates for Filing</strong> chart in the Department of State Visa Bulletin for <a href="#">November&nbsp;2026</a>.</p>
<p><strong>For Employment-Based Preference Filings:</strong></p>
<p>For all employment-based preference categories, you must use the Final Action Dates chart in the Department of State Visa Bulletin for November 2026 .</p>
<h2>Next Month&#8217;s Adjustment of Status Filing Charts</h2>
<p>For all family-sponsored preference categories, you must use the Dates for Filing chart in the Department of State Visa Bulletin for December 2026.</p>
<p>For all employment-based preference categories, you may use the Dates for Filing Visa Applications chart in the Department of State Visa Bulletin for December 2026.</p>
`;

describe('parseUscisCharts', () => {
  it('reads the chart USCIS chose for each month and group', () => {
    expect(parseUscisCharts(USCIS_HTML)).toEqual([
      { month: '2026-11-01', family: 'dates_for_filing', employment: 'final_action' },
      { month: '2026-12-01', family: 'dates_for_filing', employment: 'dates_for_filing' },
    ]);
  });

  it('returns nothing for an unrelated page', () => {
    expect(parseUscisCharts('<p>Access denied</p>')).toEqual([]);
  });
});

describe('parseUscisArchive', () => {
  // Shape of a USCIS monthly archive page ("When to File … : August 2024")
  const html = `<title>When to File Your Adjustment of Status Application for Family-Sponsored or Employment-Based Preference Visas: August 2024 | USCIS</title>
    <h2>August 2024</h2><h3>Dates for Filing for Family-Sponsored Adjustment of Status Applications</h3><table>…</table>
    <h3>Final Action Dates for Employment-Based Adjustment of Status Applications</h3><table>…</table>`;

  it('reads the chart named in each section heading', () => {
    expect(parseUscisArchive(html)).toEqual({ month: '2024-08-01', family: 'dates_for_filing', employment: 'final_action' });
  });

  it('accepts the older "Application Final Action Dates" wording', () => {
    const old = html.replace('Final Action Dates for Employment', 'Application Final Action Dates for Employment');
    expect(parseUscisArchive(old)?.employment).toBe('final_action');
  });

  it('reads the 2015–2018 wording, with the month from the link when the title lacks it', () => {
    const old = `<p>June 2016 Application Final Action Dates for Filing Family-Sponsored Preference Cases: …
      Application Final Action Dates For Employment-Based Preference Cases: …</p>`;
    expect(parseUscisArchive(old, '2016-06-01')).toEqual({ month: '2016-06-01', family: 'final_action', employment: 'final_action' });
    const dff = `<p>Dates for Filing Family-Sponsored Visa Applications … Application Final Action Dates for Employment-Based Preference Cases</p>`;
    expect(parseUscisArchive(dff, '2016-01-01')?.family).toBe('dates_for_filing');
  });

  it('returns null without a month or both sections', () => {
    expect(parseUscisArchive('<p>nothing</p>')).toBeNull();
  });
});

const row = (month: string, p: Partial<WatchRow> = {}): WatchRow => ({
  month, status: 'published', uscis_family_chart: null, uscis_employment_chart: null, admin_notified_at: null, ...p,
});

describe('planWatch', () => {
  const nov = { month: '2026-11-01', family: 'dates_for_filing' as const, employment: 'final_action' as const };
  const dec = { month: '2026-12-01', family: 'dates_for_filing' as const, employment: 'dates_for_filing' as const };

  it('fills missing USCIS charts and announces the new month once', () => {
    const plan = planWatch('2026-11-14', [nov, dec], [row('2026-11-01'), row('2026-10-01')]);
    expect(plan.setCharts).toEqual([
      { month: '2026-11-01', family: 'dates_for_filing', employment: 'final_action', exists: true },
      { month: '2026-12-01', family: 'dates_for_filing', employment: 'dates_for_filing', exists: false },
    ]);
    expect(plan.notify).toEqual({ month: '2026-12-01', reason: 'uscis_announced' });
  });

  it('does nothing when everything is already recorded', () => {
    const plan = planWatch('2026-11-20', [nov, dec], [
      row('2026-12-01', { status: 'draft', uscis_family_chart: 'dates_for_filing', uscis_employment_chart: 'dates_for_filing', admin_notified_at: '2026-11-14T14:00:00Z' }),
      row('2026-11-01', { uscis_family_chart: 'dates_for_filing', uscis_employment_chart: 'final_action' }),
    ]);
    expect(plan).toEqual({ setCharts: [], notify: null });
  });

  it('reminds on the 12th or 18th when USCIS shows nothing new', () => {
    expect(planWatch('2026-11-12', [], [row('2026-11-01')]).notify).toEqual({ month: '2026-12-01', reason: 'reminder' });
    expect(planWatch('2026-11-13', [], [row('2026-11-01')]).notify).toBeNull();
  });

  it('never re-announces a month that is already published', () => {
    expect(planWatch('2026-11-18', [dec], [row('2026-12-01'), row('2026-11-01')]).notify).toBeNull();
  });
});
