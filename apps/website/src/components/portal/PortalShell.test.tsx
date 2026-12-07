// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { PortalShell } from './PortalShell';
import type { PortalContextValue } from './PortalDataProvider';
import { eb3Case } from '@/lib/portal/test-fixtures';
import { EMPTY_PORTAL, type PortalJob } from '@/lib/portal/types';

let ctx: PortalContextValue;
let path = '/en/portal';
vi.mock('./PortalDataProvider', () => ({ usePortalData: () => ctx }));
vi.mock('next/navigation', () => ({ useParams: () => ({ locale: 'en' }), usePathname: () => path }));

afterEach(() => {
  cleanup();
  path = '/en/portal';
});

const context = (ids: string[], over: Partial<PortalContextValue> = {}): PortalContextValue => {
  const eb3List = ids.map((id) => eb3Case({ id, employer_name: `Employer ${id}`, stage: 'contract' }));
  return { state: { status: 'ready', data: { ...EMPTY_PORTAL, eb3: eb3List }, notice: null }, retry: () => {}, eb3List, selected: eb3List[0] ?? null, selectCase: () => {}, documents: { status: 'idle' }, selectedDocuments: null, reloadDocuments: () => {}, family: { status: 'idle' }, selectedFamily: null, reloadFamily: () => {}, unread: {}, jobUnread: {}, reloadUnread: () => {}, jobDocsDue: {}, reloadJobDocsDue: () => {}, profile: { status: 'loading' }, reloadProfile: () => {}, ...over };
};

describe('PortalShell', () => {
  const job = (id: string): PortalJob => ({ id, service_type: 'business', template_key: 'tx_llc', title_en: 'LLC formation', title_vi: 'Thành lập LLC', status: 'in_progress', updated_at: '2026-12-01T00:00:00Z', steps: [] });
  const withJobs = (ids: string[], jobIds: string[]): PortalContextValue => {
    const c = context(ids);
    if (c.state.status !== 'ready') throw new Error('ready expected');
    return { ...c, state: { ...c.state, data: { ...c.state.data, jobs: jobIds.map(job) } } };
  };

  it('shows the total of unread service messages on Services', () => {
    ctx = { ...withJobs([], ['j1', 'j2']), jobUnread: { j1: 2, j2: 1 } };
    render(<PortalShell><p>page</p></PortalShell>);
    const link = screen.getByRole('link', { name: /^Services/ });
    expect(link.textContent).toContain('3');
    expect(link.textContent).toContain('3 unread');
  });

  it('shows no Services badge when nothing is unread', () => {
    ctx = { ...withJobs([], ['j1']), jobUnread: { j1: 0 } };
    render(<PortalShell><p>page</p></PortalShell>);
    expect(screen.getByRole('link', { name: 'Services' }).textContent).toBe('Services');
  });

  it('gives a client with jobs and no EB-3 case Overview, Services and My profile only', () => {
    ctx = withJobs([], ['j1']);
    render(<PortalShell><p>page</p></PortalShell>);
    expect(screen.getAllByRole('link').map((a) => a.textContent)).toEqual(['Overview', 'Services', 'My profile']);
    expect(screen.getByRole('link', { name: 'Services' }).getAttribute('href')).toBe('/en/portal/services');
    expect(screen.queryByRole('combobox')).toBeNull();
  });

  it('puts Services between Messages and My profile for an EB-3 client with jobs', () => {
    ctx = withJobs(['e1'], ['j1']);
    render(<PortalShell><p>page</p></PortalShell>);
    const links = screen.getAllByRole('link').map((a) => a.textContent ?? '');
    expect(links.indexOf('Services')).toBe(links.findIndex((t) => t.startsWith('Messages')) + 1);
    expect(links[links.length - 1]).toBe('My profile');
  });

  it('has no Services item for an EB-3 client without jobs', () => {
    ctx = context(['e1']);
    render(<PortalShell><p>page</p></PortalShell>);
    expect(screen.queryByRole('link', { name: 'Services' })).toBeNull();
  });

  it('marks Services current on a service detail page', () => {
    path = '/en/portal/services/j1';
    ctx = withJobs([], ['j1']);
    render(<PortalShell><p>page</p></PortalShell>);
    expect(screen.getByRole('link', { name: 'Services' }).getAttribute('aria-current')).toBe('page');
    expect(screen.getByRole('link', { name: 'Overview' }).getAttribute('aria-current')).toBeNull();
  });

  it('shows only the page for a client with no EB-3 case and no jobs', () => {
    ctx = context([]);
    render(<PortalShell><p>old portal</p></PortalShell>);
    expect(screen.getByText('old portal')).toBeTruthy();
    expect(screen.queryByRole('navigation')).toBeNull();
  });

  it('shows only the page while loading or after an error', () => {
    ctx = context(['e1'], { state: { status: 'loading' } });
    render(<PortalShell><p>spinner page</p></PortalShell>);
    expect(screen.getByText('spinner page')).toBeTruthy();
    expect(screen.queryByRole('navigation')).toBeNull();
    cleanup();
    ctx = context(['e1'], { state: { status: 'error' }, eb3List: [] });
    render(<PortalShell><p>error page</p></PortalShell>);
    expect(screen.queryByRole('navigation')).toBeNull();
  });

  it('adds Overview and Case Details navigation for an EB-3 client and marks the current page', () => {
    ctx = context(['e1']);
    render(<PortalShell><p>page</p></PortalShell>);
    const overview = screen.getByRole('link', { name: 'Overview' });
    const caseDetails = screen.getByRole('link', { name: 'Case Details' });
    expect(overview.getAttribute('href')).toBe('/en/portal');
    expect(caseDetails.getAttribute('href')).toBe('/en/portal/case');
    expect(overview.getAttribute('aria-current')).toBe('page');
    expect(caseDetails.getAttribute('aria-current')).toBeNull();
    expect(screen.queryByRole('combobox')).toBeNull();
  });

  it('marks Case Details as current on its page', () => {
    path = '/en/portal/case';
    ctx = context(['e1']);
    render(<PortalShell><p>page</p></PortalShell>);
    expect(screen.getByRole('link', { name: 'Case Details' }).getAttribute('aria-current')).toBe('page');
    expect(screen.getByRole('link', { name: 'Overview' }).getAttribute('aria-current')).toBeNull();
  });

  it('links to the Documents page and marks it current there', () => {
    path = '/en/portal/documents';
    ctx = context(['e1']);
    render(<PortalShell><p>page</p></PortalShell>);
    const link = screen.getByRole('link', { name: 'Documents' });
    expect(link.getAttribute('href')).toBe('/en/portal/documents');
    expect(link.getAttribute('aria-current')).toBe('page');
  });

  it('shows Family between Case Details and Documents', () => {
    ctx = context(['e1']);
    render(<PortalShell><p>page</p></PortalShell>);
    const links = screen.getAllByRole('link').map((a) => a.textContent);
    expect(links.slice(0, 4)).toEqual(['Overview', 'Case Details', 'Family', 'Documents']);
    expect(screen.getByRole('link', { name: 'Family' }).getAttribute('href')).toBe('/en/portal/family');
  });

  it('lets a client with two cases pick one', () => {
    const selectCase = vi.fn();
    ctx = context(['e1', 'e2'], { selectCase });
    render(<PortalShell><p>page</p></PortalShell>);
    const picker = screen.getByRole('combobox', { name: 'Case' }) as HTMLSelectElement;
    expect(picker.options).toHaveLength(2);
    expect(picker.options[0].textContent).toContain('Employer e1');
    fireEvent.change(picker, { target: { value: 'e2' } });
    expect(selectCase).toHaveBeenCalledWith('e2');
  });

  it('adds Messages after Documents with the total unread count', () => {
    path = '/en/portal/messages';
    ctx = context(['e1', 'e2'], { unread: { e1: 2, e2: 1 } });
    render(<PortalShell><p>page</p></PortalShell>);
    const links = screen.getAllByRole('link');
    const names = links.map((l) => l.getAttribute('href'));
    expect(names.indexOf('/en/portal/messages')).toBe(names.indexOf('/en/portal/documents') + 1);
    const messages = screen.getByRole('link', { name: /Messages/ });
    expect(messages.getAttribute('aria-current')).toBe('page');
    expect(messages.textContent).toContain('3');
    expect(screen.getByRole('link', { name: /3 unread/ })).toBe(messages);
  });

  it('shows no badge when nothing is unread', () => {
    ctx = context(['e1']);
    render(<PortalShell><p>page</p></PortalShell>);
    expect(screen.getByRole('link', { name: 'Messages' }).textContent).toBe('Messages');
    expect(screen.queryByText(/unread/)).toBeNull();
  });

  it('caps the visible count at 99+ but reads the real number', () => {
    ctx = context(['e1'], { unread: { e1: 150 } });
    render(<PortalShell><p>page</p></PortalShell>);
    const messages = screen.getByRole('link', { name: /150 unread/ });
    expect(messages.textContent).toContain('99+');
    expect(messages.querySelector('[aria-hidden="true"]')?.textContent).toBe('99+');
  });

  it('has a My profile item after Messages', () => {
    ctx = context(['e1']);
    path = '/en/portal/profile';
    render(<PortalShell><p>page</p></PortalShell>);
    const links = screen.getAllByRole('link').map((a) => a.textContent);
    expect(links.indexOf('My profile')).toBeGreaterThan(links.findIndex((t) => t?.startsWith('Messages')));
    expect(screen.getByRole('link', { name: 'My profile' }).getAttribute('href')).toBe('/en/portal/profile');
    expect(screen.getByRole('link', { name: 'My profile' }).getAttribute('aria-current')).toBe('page');
  });
});
