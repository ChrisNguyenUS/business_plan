// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen, within } from '@testing-library/react';
import { Overview } from './Overview';
import { eb3Case } from '@/lib/portal/test-fixtures';
import { EMPTY_PORTAL, type PortalData, type PortalJob } from '@/lib/portal/types';

const loadActivity = vi.fn();
vi.mock('@/lib/supabase', () => ({ supabase: {} }));
vi.mock('@/lib/portal/messages', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/portal/messages')>()),
  loadActivity: (...a: unknown[]) => loadActivity(...a),
}));
beforeEach(() => loadActivity.mockReset().mockResolvedValue({ ok: true, value: [] }));

afterEach(cleanup);

const eb3 = eb3Case({ stage: 'perm_filed' });
const job = (over: Partial<PortalJob> = {}): PortalJob => ({
  id: 'j1', service_type: 'business', template_key: 'tx_llc', title_en: 'LLC formation', title_vi: 'Thành lập LLC',
  status: 'in_progress', updated_at: '2026-12-01T00:00:00Z',
  steps: [{ id: 's1', position: 1, title_en: 'Send passport', title_vi: 'Gửi passport', owner: 'client', status: 'waiting_client', client_note: 'Scan both pages', description_en: null, description_vi: null, completed_at: null }],
  ...over,
});
const view = (over: Partial<PortalData> = {}) => {
  const data: PortalData = { ...EMPTY_PORTAL, clients: [{ id: 'c1', first_name: 'John' }], eb3: [eb3], ...over };
  return render(<Overview eb3={eb3} data={data} locale="en" calendlyUrl="https://cal.example/x" />);
};

describe('Overview other services', () => {
  it('keeps an active job and the client to-do visible next to the EB-3 case', () => {
    view({ jobs: [job()] });
    const todos = screen.getByRole('region', { name: 'Your to-dos' });
    expect(within(todos).getByText('Send passport')).toBeTruthy();
    expect(within(todos).getByText('Scan both pages')).toBeTruthy();
    const services = screen.getByRole('region', { name: 'Your services' });
    expect(within(services).getByRole('heading', { name: 'Your services' })).toBeTruthy();
    expect(within(services).getByText('LLC formation')).toBeTruthy();
  });

  it('folds a finished job into the completed details, not the active list', () => {
    view({ jobs: [job({ status: 'complete', steps: [] })] });
    const services = screen.getByRole('region', { name: 'Your services' });
    const details = within(services).getByText('Completed').closest('details');
    expect(details).not.toBeNull();
    expect(details?.hasAttribute('open')).toBe(false);
    expect(within(details as HTMLElement).getByText('LLC formation')).toBeTruthy();
    expect(within(services).queryByRole('heading', { name: 'Your services' })).toBeNull();
  });

  it('adds nothing for a client with no jobs and no legacy cases', () => {
    view();
    expect(screen.queryByRole('region', { name: 'Your services' })).toBeNull();
    expect(screen.queryByRole('region', { name: 'Your to-dos' })).toBeNull();
    expect(screen.queryByText('Your services')).toBeNull();
  });

  it('shows a legacy case through its card', () => {
    view({ cases: [{ id: 'k1', case_type: 'n400', status: 'in_progress', forms: [{ form_type: 'n400', receipt_number: 'IOE123', current_uscis_status: 'Received', last_checked_at: null }] }] });
    const services = screen.getByRole('region', { name: 'Your services' });
    expect(within(services).getByText('Immigration case N400')).toBeTruthy();
  });

  it('does not repeat the EB-3 case as a card', () => {
    view({ jobs: [job()] });
    const services = screen.getByRole('region', { name: 'Your services' });
    expect(within(services).queryByText(/EB-3/)).toBeNull();
  });

  it('links an EB-3 client\'s other job to its detail page', () => {
    view({ jobs: [job()] });
    const services = screen.getByRole('region', { name: 'Your services' });
    expect(within(services).getByRole('link', { name: 'View details' }).getAttribute('href')).toBe('/en/portal/services/j1');
  });
});
