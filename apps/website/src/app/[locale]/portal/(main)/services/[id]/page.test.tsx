// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import ServiceDetailPage from './page';
import type { PortalContextValue } from '@/components/portal/PortalDataProvider';
import { EMPTY_PORTAL, type PortalJob } from '@/lib/portal/types';

let ctx: PortalContextValue;
let id = 'j1';
vi.mock('@/components/portal/PortalDataProvider', () => ({ usePortalData: () => ctx }));
vi.mock('@/components/portal/messages/Conversation', () => ({ Conversation: () => <p>conversation</p> }));
vi.mock('next/navigation', () => ({ useParams: () => ({ locale: 'en', id }) }));

afterEach(() => {
  cleanup();
  id = 'j1';
});

const job: PortalJob = { id: 'j1', service_type: 'business', template_key: 'tx_llc', title_en: 'LLC formation', title_vi: 'Thành lập LLC', status: 'in_progress', updated_at: '2026-12-01T00:00:00Z', steps: [] };
const ready = (jobs: PortalJob[]): PortalContextValue => ({ state: { status: 'ready', data: { ...EMPTY_PORTAL, jobs }, notice: null }, retry: () => {}, eb3List: [], selected: null, selectCase: () => {}, documents: { status: 'idle' }, selectedDocuments: null, reloadDocuments: () => {}, family: { status: 'idle' }, selectedFamily: null, reloadFamily: () => {}, unread: {}, jobUnread: {}, reloadUnread: () => {}, jobDocsDue: {}, reloadJobDocsDue: () => {}, profile: { status: 'loading' }, reloadProfile: () => {} });

describe('ServiceDetailPage', () => {
  it('shows the service with that id', () => {
    ctx = ready([job]);
    render(<ServiceDetailPage />);
    expect(screen.getByRole('heading', { level: 1, name: 'LLC formation' })).toBeTruthy();
  });

  it('says not found for an unknown id, with a way back', () => {
    id = 'not-mine';
    ctx = ready([job]);
    render(<ServiceDetailPage />);
    expect(screen.getByText('This service was not found.')).toBeTruthy();
    expect(screen.getByRole('link', { name: '← Back to Services' }).getAttribute('href')).toBe('/en/portal/services');
  });

  it('says not found for a client with no services', () => {
    ctx = ready([]);
    render(<ServiceDetailPage />);
    expect(screen.getByText('This service was not found.')).toBeTruthy();
  });

  it('shows the load error with retry', () => {
    ctx = { ...ready([]), state: { status: 'error' } };
    render(<ServiceDetailPage />);
    expect(screen.getByRole('alert').textContent).toContain("We couldn't load your file.");
    expect(screen.queryByText('This service was not found.')).toBeNull();
  });
});
