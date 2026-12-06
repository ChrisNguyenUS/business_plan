// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { CaseDetails } from './CaseDetails';
import { eb3Case } from '@/lib/portal/test-fixtures';
import type { PortalEb3 } from '@/lib/portal/types';

afterEach(cleanup);

const view = (eb3: PortalEb3, locale: 'en' | 'vi' = 'en') => render(<CaseDetails eb3={eb3} locale={locale} />);

const full = eb3Case({
  stage: 'perm_filed', eta9089_filed_on: '2026-11-02', job_title: 'Restaurant Cook', employer_name: 'ABC Restaurant LLC',
  employer_city: 'Charlotte', employer_state: 'North Carolina', wage_amount: 15, wage_unit: 'hour', work_schedule: 'Full-time', hours_per_week: 40,
  job_description: 'Prepares and cooks meals.',
  events: [{ kind: 'stage_change', from_stage: 'contract', to_stage: 'employer_match', body: null, created_at: '2026-10-10T12:00:00Z' }],
  milestones: [{ stage: 'perm_filed', flag: 'waiting_government', completed_on: null, client_note: 'DOL is reviewing', updated_at: '2026-12-04T00:00:00Z' }],
});

describe('Progress Tracker', () => {
  it('is the first tab and lists three phases with the current one open', () => {
    view(full);
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Case Details – EB-3');
    expect(screen.getByRole('tab', { name: 'Progress Tracker' }).getAttribute('aria-selected')).toBe('true');
    const phases = document.querySelectorAll('details');
    expect(phases).toHaveLength(3);
    expect(phases[0].hasAttribute('open')).toBe(true);
    expect(phases[1].hasAttribute('open')).toBe(false);
    expect(within(phases[0] as HTMLElement).getByText('Employer & PERM')).toBeTruthy();
    expect(within(phases[0] as HTMLElement).getByText('3 of 5 milestones completed')).toBeTruthy();
  });

  it('shows each milestone with status, date, description and Manna note', () => {
    view(full);
    const row = document.getElementById('milestone-perm_filed') as HTMLElement;
    expect(within(row).getByText('PERM filed')).toBeTruthy();
    expect(within(row).getByText('Waiting for Government')).toBeTruthy();
    expect(within(row).getByText('The PERM labor certification application has been submitted to the Department of Labor.')).toBeTruthy();
    expect(within(row).getByText('Note from Manna')).toBeTruthy();
    expect(within(row).getByText('DOL is reviewing')).toBeTruthy();
    const done = document.getElementById('milestone-contract') as HTMLElement;
    expect(within(done).getByText('Completed')).toBeTruthy();
    expect(within(done).getByText('Completed Oct 10, 2026')).toBeTruthy();
    const todo = document.getElementById('milestone-i140_filed') as HTMLElement;
    expect(within(todo).getByText('Not Started')).toBeTruthy();
  });

  it('shows the case summary with labels for what does not exist yet', () => {
    view(full);
    const summary = screen.getByRole('complementary', { name: 'Case Summary' });
    expect(within(summary).getByText('EB-3')).toBeTruthy();
    expect(within(summary).getByText('Nov 2, 2026')).toBeTruthy();
    expect(within(summary).getAllByText('Not Yet Assigned').length).toBe(2);
    expect(within(summary).getByText('Not Yet Filed')).toBeTruthy();
  });
});

describe('Employment', () => {
  it('shows the sponsoring employer and job, wage with its unit', () => {
    view(full);
    fireEvent.click(screen.getByRole('tab', { name: 'Employment' }));
    const panel = screen.getByRole('tabpanel');
    expect(within(panel).getByText('Employment Information')).toBeTruthy();
    expect(within(panel).getByText('Restaurant Cook')).toBeTruthy();
    expect(within(panel).getByText('ABC Restaurant LLC')).toBeTruthy();
    expect(within(panel).getByText('Charlotte, North Carolina')).toBeTruthy();
    expect(within(panel).getByText('$15.00 / hour')).toBeTruthy();
    expect(within(panel).getByText('Full-time · 40 hours/week')).toBeTruthy();
    expect(within(panel).getByText('View details')).toBeTruthy();
    expect(within(panel).getByText('Prepares and cooks meals.')).toBeTruthy();
  });

  it('says so when the employer is not known yet', () => {
    view(eb3Case());
    fireEvent.click(screen.getByRole('tab', { name: 'Employment' }));
    expect(screen.getByText('Your employer and job details are not available yet.')).toBeTruthy();
  });
});

describe('Case Information', () => {
  it('groups by agency and shows labels instead of blanks', () => {
    view(full);
    fireEvent.click(screen.getByRole('tab', { name: 'Case Information' }));
    const panel = screen.getByRole('tabpanel');
    // "Priority Date" is both a section title and a row label, so match the heading by role.
    for (const title of ['DOL / PERM', 'Priority Date']) expect(within(panel).getByRole('heading', { level: 3, name: title })).toBeTruthy();
    expect(within(panel).queryByText('NVC')).toBeNull();
    expect(within(panel).getByText('PERM Case Number').nextElementSibling?.textContent).toBe('Not Yet Assigned');
    expect(within(panel).getByText('ETA-9089 Filing Date').nextElementSibling?.textContent).toBe('Nov 2, 2026');
    expect(within(panel).getByText('Established by PERM filing date')).toBeTruthy();
  });

  it('shows Not Yet Established before PERM is filed', () => {
    view(eb3Case({ stage: 'contract' }));
    fireEvent.click(screen.getByRole('tab', { name: 'Case Information' }));
    expect(screen.getByText('Priority Date', { selector: 'dt' }).nextElementSibling?.textContent).toBe('Not Yet Established');
  });
});

describe('a minimal case', () => {
  it('renders every tab without null, undefined or NaN', () => {
    const { container } = view(eb3Case());
    for (const name of ['Progress Tracker', 'Employment', 'Case Information']) {
      fireEvent.click(screen.getByRole('tab', { name }));
      expect(container.textContent).not.toMatch(/null|undefined|NaN/);
    }
  });

  it('speaks Vietnamese', () => {
    view(eb3Case({ stage: 'contract' }), 'vi');
    expect(screen.getByRole('tab', { name: 'Tiến độ' })).toBeTruthy();
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Chi tiết hồ sơ – EB-3');
  });
});

describe('phase accordion', () => {
  it('opens the phase currentPhaseIndex returns when no phase summary is current (waiting_pd)', () => {
    view(eb3Case({ stage: 'waiting_pd' }));
    const phases = document.querySelectorAll('details');
    expect(phases).toHaveLength(3);
    expect(phases[0].hasAttribute('open')).toBe(false);
    expect(phases[1].hasAttribute('open')).toBe(true);
    expect(within(phases[1] as HTMLElement).getByText('USCIS / I-140')).toBeTruthy();
    expect(phases[2].hasAttribute('open')).toBe(false);
  });
});

describe('phase accordion with an action required', () => {
  it('opens a later phase that holds an action_required milestone so a hash link can reveal it', () => {
    view(eb3Case({
      stage: 'contract',
      milestones: [{ stage: 'i140_filed', flag: 'action_required', completed_on: null, client_note: 'Please sign', updated_at: '2026-12-04T00:00:00Z' }],
    }));
    const phases = document.querySelectorAll('details');
    expect(phases[0].hasAttribute('open')).toBe(true);
    expect(phases[1].hasAttribute('open')).toBe(true);
    expect(phases[2].hasAttribute('open')).toBe(false);
  });
});

describe('tabs', () => {
  it('points aria-controls only at the rendered panel', () => {
    view(full);
    const tabs = screen.getAllByRole('tab');
    const panel = screen.getByRole('tabpanel');
    for (const t of tabs) {
      if (t.getAttribute('aria-selected') === 'true') expect(t.getAttribute('aria-controls')).toBe(panel.id);
      else expect(t.hasAttribute('aria-controls')).toBe(false);
    }
    fireEvent.click(screen.getByRole('tab', { name: 'Employment' }));
    expect(screen.getByRole('tab', { name: 'Employment' }).getAttribute('aria-controls')).toBe(screen.getByRole('tabpanel').id);
    expect(screen.getByRole('tab', { name: 'Progress Tracker' }).hasAttribute('aria-controls')).toBe(false);
  });
});
