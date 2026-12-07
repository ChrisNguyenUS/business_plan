// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';

const data = vi.fn();
vi.mock('next/navigation', () => ({ useParams: () => ({ locale: 'en' }) }));
vi.mock('@/components/portal/PortalDataProvider', () => ({ usePortalData: () => data() }));
vi.mock('@/components/portal/family/FamilyCenter', () => ({
  FamilyCenter: (p: { family: { eb3_case_id: string } }) => <p>center {p.family.eb3_case_id}</p>,
}));

import FamilyPage from './page';

afterEach(cleanup);

const selected = { id: 'c1', stage: 'nvc' };
const ready = { status: 'ready', data: { eb3: [selected] }, notice: null };

describe('FamilyPage', () => {
  it('shows the family center for the selected case', () => {
    data.mockReturnValue({ state: ready, retry: vi.fn(), selected, family: { status: 'ready', cases: [] }, selectedFamily: { eb3_case_id: 'c1', stage: 'nvc', people: [], requests: [] }, reloadFamily: vi.fn(), unread: {}, jobUnread: {}, reloadUnread: vi.fn(), profile: { status: 'loading' }, reloadProfile: vi.fn() });
    render(<FamilyPage />);
    expect(screen.getByText('center c1')).toBeTruthy();
  });

  it('offers a retry when the family fails to load', () => {
    const reloadFamily = vi.fn();
    data.mockReturnValue({ state: ready, retry: vi.fn(), selected, family: { status: 'error' }, selectedFamily: null, reloadFamily, unread: {}, jobUnread: {}, reloadUnread: vi.fn(), profile: { status: 'loading' }, reloadProfile: vi.fn() });
    render(<FamilyPage />);
    expect(screen.getByRole('alert').textContent).toContain('We could not load your family details.');
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(reloadFamily).toHaveBeenCalled();
  });
});
