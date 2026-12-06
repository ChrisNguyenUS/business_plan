// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, render, screen, within } from '@testing-library/react';
import { Overview } from './Overview';
import { eb3Case } from '@/lib/portal/test-fixtures';
import { EMPTY_PORTAL, type PortalData, type PortalEb3 } from '@/lib/portal/types';
import type { PortalCaseDocuments, PortalDocRequest } from '@/lib/portal/documents';

afterEach(cleanup);

const dataFor = (eb3: PortalEb3, first = 'John'): PortalData => ({ ...EMPTY_PORTAL, clients: [{ id: 'c1', first_name: first }], eb3: [eb3] });
const view = (eb3: PortalEb3, data = dataFor(eb3), locale: 'en' | 'vi' = 'en') =>
  render(<Overview eb3={eb3} data={data} locale={locale} calendlyUrl="https://cal.example/x" />);

const full = eb3Case({
  stage: 'perm_filed', job_title: 'Restaurant Cook', employer_name: 'ABC Restaurant LLC', dependents_count: 3, updated_at: '2026-12-05T18:00:00Z',
  events: [{ kind: 'stage_change', from_stage: 'employer_match', to_stage: 'perm_filed', body: null, created_at: '2026-12-05T18:00:00Z' }],
  milestones: [{ stage: 'perm_filed', flag: 'action_required', completed_on: null, client_note: 'Please sign the ETA-9089', updated_at: '2026-12-04T00:00:00Z' }],
});

describe('Overview with a full case', () => {
  it('greets the client, shows the status badge and the last update', () => {
    view(full);
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Welcome back, John');
    expect(screen.getByText("Here's an overview of your EB-3 application.")).toBeTruthy();
    expect(screen.getByText('Active Case')).toBeTruthy();
    expect(screen.getByText('Last updated: Dec 5, 2026')).toBeTruthy();
  });

  it('shows the phase, the milestone count and what the current stage means, without a percentage', () => {
    const { container } = view(full);
    const card = screen.getByRole('region', { name: 'EB-3 Application' });
    expect(within(card).getByText('Phase 1 of 3')).toBeTruthy();
    expect(within(card).getByText('3 of 14 milestones completed')).toBeTruthy();
    expect(within(card).getByText('The PERM labor certification application has been submitted to the Department of Labor.')).toBeTruthy();
    expect(within(card).getByText('Restaurant Cook · ABC Restaurant LLC')).toBeTruthy();
    expect(card.querySelector('[aria-current="step"]')?.textContent).toContain('Employer & PERM');
    expect(container.textContent).not.toMatch(/%/);
  });

  it('counts family and pending actions from the case', () => {
    view(full);
    const stats = screen.getByRole('region', { name: 'Key statistics' });
    expect(within(stats).getByText('Family Members').nextElementSibling?.textContent).toBe('4');
    expect(within(stats).getByText('Pending Actions').nextElementSibling?.textContent).toBe('1');
    expect(within(stats).getByText('Current Stage').nextElementSibling?.textContent).toBe('PERM filed');
    expect(within(stats).queryByText(/Documents/)).toBeNull();
  });

  it('lists the action required with a link to its milestone', () => {
    view(full);
    const next = screen.getByRole('region', { name: 'Action Required' });
    expect(within(next).getByText('PERM filed')).toBeTruthy();
    expect(within(next).getByText('Please sign the ETA-9089')).toBeTruthy();
    expect(within(next).getByRole('link', { name: 'View details' }).getAttribute('href')).toBe('/en/portal/case#milestone-perm_filed');
  });

  it('lists recent activity from visible history and milestone notes', () => {
    view(full);
    const activity = screen.getByRole('region', { name: 'Recent Activity' });
    expect(within(activity).getByText('Case status updated to PERM filed')).toBeTruthy();
    expect(within(activity).getByText('PERM filed: note from Manna')).toBeTruthy();
    expect(within(activity).getByText('Please sign the ETA-9089')).toBeTruthy();
  });

  it('keeps the other services below, three at most, with the booking links', () => {
    view(full);
    const more = screen.getByRole('region', { name: 'Explore Other Manna Services' });
    const cards = within(more).getAllByRole('article');
    expect(cards).toHaveLength(3);
    expect(within(cards[0]).getByRole('link', { name: 'Book' }).getAttribute('href')).toContain('https://cal.example/x?utm_source=portal');
    expect(within(cards[0]).getByRole('link', { name: 'Learn more' }).getAttribute('href')).toBe('/en/services/personal-documents');
  });
});

describe('Overview states', () => {
  it('renders a minimal case without null, undefined or NaN and without empty cards', () => {
    const minimal = eb3Case();
    const { container } = view(minimal, { ...EMPTY_PORTAL, eb3: [minimal] });
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('EB-3 Application');
    expect(screen.queryByRole('region', { name: 'Action Required' })).toBeNull();
    expect(screen.getByText('No recent updates.')).toBeTruthy();
    const stats = screen.getByRole('region', { name: 'Key statistics' });
    expect(within(stats).getByText('Pending Actions').nextElementSibling?.textContent).toBe('0');
    expect(within(stats).getByText('Family Members').nextElementSibling?.textContent).toBe('1');
    expect(container.textContent).not.toMatch(/null|undefined|NaN/);
  });

  it('shows the on-hold banner and badge', () => {
    view(eb3Case({ stage: 'on_hold', events: [{ kind: 'stage_change', from_stage: 'contract', to_stage: 'on_hold', body: null, created_at: '2026-12-01T00:00:00Z' }] }));
    expect(screen.getByText('On Hold', { selector: 'header span' })).toBeTruthy();
    expect(screen.getByRole('status').textContent).toContain('Your case is on hold');
  });

  it('shows the waiting-for-priority-date banner without a current milestone', () => {
    view(eb3Case({ stage: 'waiting_pd' }));
    expect(screen.getByRole('status').textContent).toContain('Priority Date');
  });

  it('marks a finished case as completed', () => {
    view(eb3Case({ stage: 'entered_us' }));
    expect(screen.getByText('Completed', { selector: 'header span' })).toBeTruthy();
  });

  it('does not nag about action flags on a cancelled case', () => {
    view(eb3Case({
      stage: 'cancelled',
      events: [{ kind: 'stage_change', from_stage: 'perm_filed', to_stage: 'cancelled', body: null, created_at: '2026-12-01T00:00:00Z' }],
      milestones: [{ stage: 'perm_filed', flag: 'action_required', completed_on: null, client_note: 'Please sign the ETA-9089', updated_at: '2026-12-04T00:00:00Z' }],
    }));
    expect(screen.queryByRole('region', { name: 'Action Required' })).toBeNull();
    const stats = screen.getByRole('region', { name: 'Key statistics' });
    expect(within(stats).getByText('Pending Actions').nextElementSibling?.textContent).toBe('0');
  });

  it('speaks Vietnamese', () => {
    view(full, dataFor(full, 'An'), 'vi');
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Chào mừng trở lại, An');
    expect(screen.getByText('Chặng 1/3')).toBeTruthy();
  });
});

const docReq = (over: Partial<PortalDocRequest>): PortalDocRequest => ({
  id: 'r1', dependent_id: null, category_en: 'Personal Identity', category_vi: 'Nhân thân', direction: 'to_client', source: 'staff',
  title_en: 'Passport', title_vi: 'Hộ chiếu', required: true, requested_on: '2026-12-01', due_on: null, instructions: null,
  status: 'required', review_note: null, client_updated_at: '2026-12-01T00:00:00Z', files: [], ...over,
});
const docsFor = (requests: PortalDocRequest[]): PortalCaseDocuments => ({
  eb3_case_id: 'e1', people: [{ id: null, name: 'John Smith', relation: 'principal' }], requests,
});

describe('Overview with documents', () => {
  const caseOnly = eb3Case({ stage: 'nvc', updated_at: '2026-11-01T00:00:00Z' });
  const renderWith = (documents: PortalCaseDocuments | null) =>
    render(<Overview eb3={caseOnly} data={dataFor(caseOnly)} locale="en" calendlyUrl="https://cal.example/x" documents={documents} />);

  it('counts received documents and adds owed ones to pending actions', () => {
    renderWith(docsFor([
      docReq({ id: 'a', due_on: '2027-01-10' }),
      docReq({ id: 'b', title_en: 'Birth certificate', status: 'approved', files: [{ id: 'f', storage_path: 'p', file_name: 'b.pdf', mime_type: 'application/pdf', size_bytes: 1, uploaded_by_staff: false, comment: null, created_at: '2026-12-02T00:00:00Z' }] }),
    ]));
    const stats = screen.getByRole('region', { name: 'Key statistics' });
    expect(within(stats).getByText('Documents Received').nextElementSibling?.textContent).toBe('1');
    expect(within(stats).getByText('Pending Actions').nextElementSibling?.textContent).toBe('1');
    const next = screen.getByRole('region', { name: 'Action Required' });
    expect(next.textContent).toContain('Passport');
    expect(next.textContent).toContain('Due Jan 10, 2027');
    expect(within(next).getByRole('link', { name: 'Upload' }).getAttribute('href')).toBe('/en/portal/documents');
  });

  it('shows document changes in recent activity, newest first', () => {
    renderWith(docsFor([docReq({ status: 'approved', client_updated_at: '2026-12-03T00:00:00Z' })]));
    const activity = screen.getByRole('region', { name: 'Recent Activity' });
    expect(activity.textContent).toContain('Passport (John Smith) approved');
  });

  it('renders without document parts when documents did not load', () => {
    renderWith(null);
    expect(screen.queryByText('Documents Received')).toBeNull();
    expect(screen.queryByRole('region', { name: 'Action Required' })).toBeNull();
  });
});
