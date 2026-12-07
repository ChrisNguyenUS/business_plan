// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import PortalPage from './page';
import type { PortalContextValue } from '@/components/portal/PortalDataProvider';
import { eb3Case } from '@/lib/portal/test-fixtures';
import { EMPTY_PORTAL, type PortalJob } from '@/lib/portal/types';

let ctx: PortalContextValue;
vi.mock('@/components/portal/PortalDataProvider', () => ({ usePortalData: () => ctx }));
vi.mock('next/navigation', () => ({ useParams: () => ({ locale: 'en' }) }));
vi.mock('@/components/portal/overview/Overview', () => ({ Overview: () => <p>overview</p> }));

afterEach(cleanup);

const eb3Context = (notice: 'ambiguous' | null): PortalContextValue => {
  const eb3 = eb3Case({ id: 'e1' });
  return { state: { status: 'ready', data: { ...EMPTY_PORTAL, eb3: [eb3] }, notice }, retry: () => {}, eb3List: [eb3], selected: eb3, selectCase: () => {}, documents: { status: 'idle' }, selectedDocuments: null, reloadDocuments: () => {}, family: { status: 'idle' }, selectedFamily: null, reloadFamily: () => {}, unread: {}, jobUnread: {}, reloadUnread: () => {}, jobDocsDue: {}, reloadJobDocsDue: () => {}, profile: { status: 'loading' }, reloadProfile: () => {} };
};

describe('PortalPage for an EB-3 client', () => {
  it('shows the ambiguous-link notice above the Overview', () => {
    ctx = eb3Context('ambiguous');
    render(<PortalPage />);
    expect(screen.getByText('Contact Manna to connect your file.')).toBeTruthy();
    expect(screen.getByText('overview')).toBeTruthy();
  });

  it('shows no notice when the link is unambiguous', () => {
    ctx = eb3Context(null);
    render(<PortalPage />);
    expect(screen.getByText('overview')).toBeTruthy();
    expect(screen.queryByText('Contact Manna to connect your file.')).toBeNull();
  });
});

describe('PortalPage for a client without an EB-3 case', () => {
  const job: PortalJob = { id: 'j1', service_type: 'business', template_key: 'tx_llc', title_en: 'LLC formation', title_vi: 'Thành lập LLC', status: 'in_progress', updated_at: '2026-12-01T00:00:00Z', steps: [] };
  const ctxWith = (jobs: PortalJob[]): PortalContextValue => ({ ...eb3Context(null), state: { status: 'ready', data: { ...EMPTY_PORTAL, jobs }, notice: null }, eb3List: [], selected: null });

  it('drops the My profile link when the menu has it (client with a job)', () => {
    ctx = ctxWith([job]);
    render(<PortalPage />);
    expect(screen.getByText('LLC formation')).toBeTruthy();
    expect(screen.queryByRole('link', { name: 'My profile' })).toBeNull();
  });

  it('keeps the My profile link for a client with no menu', () => {
    ctx = ctxWith([]);
    render(<PortalPage />);
    expect(screen.getByRole('link', { name: 'My profile' })).toBeTruthy();
  });
});
