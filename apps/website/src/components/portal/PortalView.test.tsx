// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { PortalView } from './PortalView';
import { EMPTY_PORTAL, type PortalData } from '@/lib/portal/types';
import { eb3Case } from '@/lib/portal/test-fixtures';

afterEach(cleanup);

const data: PortalData = {
  clients: [{ id: 'c1', first_name: 'An' }, { id: 'c2', first_name: 'Binh' }],
  jobs: [{
    id: 'j1', service_type: 'business', template_key: 'tx_llc', title_en: 'LLC formation', title_vi: 'Thành lập LLC',
    status: 'in_progress', updated_at: '2026-12-01T00:00:00Z',
    steps: [
      { id: 's1', position: 1, title_en: 'Send passport', title_vi: 'Gửi passport', owner: 'client', status: 'waiting_client', client_note: 'Scan both pages', description_en: null, description_vi: null, completed_at: null },
      { id: 's2', position: 2, title_en: 'File LLC', title_vi: 'Nộp LLC', owner: 'manna', status: 'done', client_note: null, description_en: null, description_vi: null, completed_at: null },
    ],
  }],
  eb3: [],
  cases: [{ id: 'k1', case_type: 'n400', status: 'approved', forms: [{ form_type: 'n400', receipt_number: 'IOE123', current_uscis_status: 'Approved', last_checked_at: null }] }],
};

const view = (over: Partial<Parameters<typeof PortalView>[0]> = {}) =>
  render(<PortalView data={data} locale="en" calendlyUrl="https://cal.example/x" notice={null} error={false} onRetry={() => {}} {...over} />);

describe('PortalView', () => {
  it('shows unread service messages on the job card', () => {
    view({ jobUnread: { j1: 4 } });
    expect(screen.getByText('4 new messages')).toBeTruthy();
  });

  it('greets the first client and shows the services of every linked client', () => {
    view();
    expect(screen.getByText('Hello An')).toBeTruthy();
    expect(screen.getByText('LLC formation')).toBeTruthy();
    expect(screen.getByText('Immigration case N400')).toBeTruthy();
  });

  it('lists the client to-dos with the note from Manna', () => {
    view();
    const todos = screen.getByRole('region', { name: 'Your to-dos' });
    expect(within(todos).getByText('Send passport')).toBeTruthy();
    expect(within(todos).getByText('Scan both pages')).toBeTruthy();
    expect(within(todos).queryByText('File LLC')).toBeNull();
  });

  it('hides the to-dos when there are none and folds finished records away', () => {
    view({ data: { ...data, jobs: [] } });
    expect(screen.queryByRole('region', { name: 'Your to-dos' })).toBeNull();
    const done = screen.getByText('Completed').closest('details');
    expect(done).not.toBeNull();
    expect(done?.hasAttribute('open')).toBe(false);
  });

  it('never shows an EB-3 section to a client without one', () => {
    view();
    expect(screen.queryByText(/EB-3/)).toBeNull();
  });

  it('suggests at most three related services with Learn more and Book', () => {
    view();
    const column = screen.getByRole('complementary', { name: 'Other services you may need' });
    const cards = within(column).getAllByRole('article');
    expect(cards).toHaveLength(3);
    expect(within(column).queryByText('Business setup')).toBeNull();
    expect(within(cards[0]).getByRole('link', { name: 'Learn more' }).getAttribute('href')).toBe('/en/services/personal-documents');
    expect(within(cards[0]).getByRole('link', { name: 'Book' }).getAttribute('href')).toContain('https://cal.example/x');
    expect(within(column).getByText('Texas only')).toBeTruthy();
  });

  it('shows the empty state, the ambiguous notice and a load error with retry', () => {
    const onRetry = vi.fn();
    view({ data: EMPTY_PORTAL, notice: 'ambiguous' });
    expect(screen.getByText('No file is connected to this account yet.')).toBeTruthy();
    expect(screen.getByText('Contact Manna to connect your file.')).toBeTruthy();
    cleanup();
    view({ data: EMPTY_PORTAL, error: true, onRetry });
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(onRetry).toHaveBeenCalled();
    expect(screen.getByRole('complementary', { name: 'Other services you may need' })).toBeTruthy();
  });

  it('shows an on-hold EB-3 case with its stage and no current step', () => {
    view({ data: { ...EMPTY_PORTAL, clients: data.clients, eb3: [eb3Case({ id: 'e1', stage: 'on_hold', priority_date: '2026-03-01', employer_name: 'Acme Farms', job_title: 'Packer' })] } });
    expect(screen.getByText('On hold')).toBeTruthy();
    expect(screen.getByText('Mar 1, 2026')).toBeTruthy();
    expect(document.querySelector('[aria-current="step"]')).toBeNull();
  });

  it('links each job card to its detail page', () => {
    view();
    expect(screen.getByRole('link', { name: 'View details' }).getAttribute('href')).toBe('/en/portal/services/j1');
  });

  it('shows the My profile link only when there is no menu', () => {
    view();
    expect(screen.getByRole('link', { name: 'My profile' }).getAttribute('href')).toBe('/en/portal/profile');
    cleanup();
    view({ hasMenu: true });
    expect(screen.queryByRole('link', { name: 'My profile' })).toBeNull();
  });
});
