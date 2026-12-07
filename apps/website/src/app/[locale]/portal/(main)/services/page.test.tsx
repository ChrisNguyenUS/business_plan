// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import ServicesPage from './page';
import type { PortalContextValue } from '@/components/portal/PortalDataProvider';
import { EMPTY_PORTAL } from '@/lib/portal/types';

let ctx: PortalContextValue;
vi.mock('@/components/portal/PortalDataProvider', () => ({ usePortalData: () => ctx }));
vi.mock('next/navigation', () => ({ useParams: () => ({ locale: 'en' }) }));

afterEach(cleanup);

const base = (state: PortalContextValue['state'], retry = () => {}): PortalContextValue => ({ state, retry, eb3List: [], selected: null, selectCase: () => {}, documents: { status: 'idle' }, selectedDocuments: null, reloadDocuments: () => {}, family: { status: 'idle' }, selectedFamily: null, reloadFamily: () => {}, unread: {}, jobUnread: {}, reloadUnread: () => {}, jobDocsDue: {}, reloadJobDocsDue: () => {}, profile: { status: 'loading' }, reloadProfile: () => {} });

describe('ServicesPage', () => {
  it('shows the load error with a working retry', () => {
    const retry = vi.fn();
    ctx = base({ status: 'error' }, retry);
    render(<ServicesPage />);
    expect(screen.getByRole('alert').textContent).toContain("We couldn't load your file.");
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(retry).toHaveBeenCalledTimes(1);
  });

  it('shows the list once ready', () => {
    ctx = base({ status: 'ready', data: EMPTY_PORTAL, notice: null });
    render(<ServicesPage />);
    expect(screen.getByText('You have no other services with Manna yet.')).toBeTruthy();
  });

  it('shows no list while loading', () => {
    ctx = base({ status: 'loading' });
    render(<ServicesPage />);
    expect(screen.queryByRole('heading', { name: 'Services' })).toBeNull();
  });
});
