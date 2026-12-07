// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { PortalDataProvider, usePortalData } from './PortalDataProvider';
import type { DocumentsState, FamilyState, PortalState } from '@/lib/portal/fetch';
import type { ProfileState } from '@/lib/portal/profile';
import { eb3Case } from '@/lib/portal/test-fixtures';
import { EMPTY_PORTAL } from '@/lib/portal/types';

const USER = { id: 'u1' };
vi.mock('@/components/providers/AuthProvider', () => ({ useAuth: () => ({ user: USER, loading: false }) }));

afterEach(cleanup);

const ready = (ids: string[]): PortalState => ({ status: 'ready', data: { ...EMPTY_PORTAL, eb3: ids.map((id) => eb3Case({ id })) }, notice: null });

function Probe() {
  const { state, selected, selectCase, retry, eb3List, documents, selectedDocuments, reloadDocuments, family, selectedFamily, reloadFamily, unread, reloadUnread, profile, reloadProfile } = usePortalData();
  return (
    <div>
      <p data-testid="status">{state.status}</p>
      <p data-testid="selected">{selected?.id ?? 'none'}</p>
      <p data-testid="count">{eb3List.length}</p>
      <p data-testid="docs">{documents.status}</p>
      <p data-testid="docs-case">{selectedDocuments?.eb3_case_id ?? 'none'}</p>
      <p data-testid="fam">{family.status}</p>
      <p data-testid="fam-case">{selectedFamily?.eb3_case_id ?? 'none'}</p>
      <p data-testid="unread">{JSON.stringify(unread)}</p>
      <p data-testid="profile">{profile.status === 'ready' ? profile.profile?.phone ?? 'null' : profile.status}</p>
      <button onClick={reloadProfile}>reload profile</button>
      <button onClick={reloadUnread}>reload unread</button>
      <button onClick={reloadFamily}>reload family</button>
      <button onClick={() => selectCase('e2')}>pick</button>
      <button onClick={retry}>retry</button>
      <button onClick={reloadDocuments}>reload docs</button>
    </div>
  );
}

const noDocs = async (): Promise<DocumentsState> => ({ status: 'ready', cases: [] });
const noFamily = async (): Promise<FamilyState> => ({ status: 'ready', cases: [] });
const noUnread = async (): Promise<Record<string, number> | null> => ({});
const noProfile = async (): Promise<ProfileState> => ({ status: 'ready', profile: null });
const mount = (
  loader: () => Promise<PortalState>,
  documentsLoader: () => Promise<DocumentsState> = noDocs,
  familyLoader: () => Promise<FamilyState> = noFamily,
  unreadLoader: () => Promise<Record<string, number> | null> = noUnread,
  profileLoader: () => Promise<ProfileState> = noProfile,
) =>
  render(<PortalDataProvider loader={loader} documentsLoader={documentsLoader} familyLoader={familyLoader} unreadLoader={unreadLoader} profileLoader={profileLoader}><Probe /></PortalDataProvider>);

describe('PortalDataProvider', () => {
  it('loads the profile for every signed-in user, even without an EB-3 case', async () => {
    const profileLoader = vi.fn(async (): Promise<ProfileState> => ({
      status: 'ready',
      profile: { first_name: 'Bao', middle_name: null, last_name: 'Tran', email: null, phone: '5551234', preferred_language: null },
    }));
    mount(async () => ready([]), noDocs, noFamily, noUnread, profileLoader);
    await waitFor(() => expect(screen.getByTestId('profile').textContent).toBe('5551234'));
    expect(profileLoader).toHaveBeenCalledTimes(1);
  });

  it('keeps the shown profile while reloading and after a failed reload', async () => {
    const profileLoader = vi.fn<() => Promise<ProfileState>>()
      .mockResolvedValueOnce({ status: 'ready', profile: { first_name: null, middle_name: null, last_name: null, email: null, phone: '111 1111', preferred_language: null } })
      .mockResolvedValueOnce({ status: 'error' });
    mount(async () => ready([]), noDocs, noFamily, noUnread, profileLoader);
    await waitFor(() => expect(screen.getByTestId('profile').textContent).toBe('111 1111'));
    fireEvent.click(screen.getByText('reload profile'));
    await waitFor(() => expect(profileLoader).toHaveBeenCalledTimes(2));
    expect(screen.getByTestId('profile').textContent).toBe('111 1111');
  });

  it('loads once and picks the first (newest) case by default', async () => {
    const loader = vi.fn(async () => ready(['e1', 'e2']));
    mount(loader);
    expect(screen.getByTestId('status').textContent).toBe('loading');
    await waitFor(() => expect(screen.getByTestId('status').textContent).toBe('ready'));
    expect(screen.getByTestId('selected').textContent).toBe('e1');
    expect(loader).toHaveBeenCalledTimes(1);
  });

  it('switches between two cases without refetching', async () => {
    const loader = vi.fn(async () => ready(['e1', 'e2']));
    mount(loader);
    await waitFor(() => expect(screen.getByTestId('status').textContent).toBe('ready'));
    fireEvent.click(screen.getByText('pick'));
    expect(screen.getByTestId('selected').textContent).toBe('e2');
    expect(loader).toHaveBeenCalledTimes(1);
  });

  it('has no selected case for a client without EB-3', async () => {
    mount(async () => ready([]));
    await waitFor(() => expect(screen.getByTestId('status').textContent).toBe('ready'));
    expect(screen.getByTestId('selected').textContent).toBe('none');
    expect(screen.getByTestId('count').textContent).toBe('0');
  });

  it('shows an error and loads again on retry', async () => {
    const loader = vi.fn<() => Promise<PortalState>>().mockResolvedValueOnce({ status: 'error' }).mockResolvedValueOnce(ready(['e1']));
    mount(loader);
    await waitFor(() => expect(screen.getByTestId('status').textContent).toBe('error'));
    fireEvent.click(screen.getByText('retry'));
    await waitFor(() => expect(screen.getByTestId('status').textContent).toBe('ready'));
    expect(loader).toHaveBeenCalledTimes(2);
  });

  it('loads documents once for EB-3 clients and matches them to the selected case', async () => {
    const docs = vi.fn(async (): Promise<DocumentsState> => ({
      status: 'ready',
      cases: [{ eb3_case_id: 'e2', people: [], requests: [] }, { eb3_case_id: 'e1', people: [], requests: [] }],
    }));
    mount(async () => ready(['e1', 'e2']), docs);
    await waitFor(() => expect(screen.getByTestId('docs').textContent).toBe('ready'));
    expect(screen.getByTestId('docs-case').textContent).toBe('e1');
    fireEvent.click(screen.getByText('pick'));
    expect(screen.getByTestId('docs-case').textContent).toBe('e2');
    expect(docs).toHaveBeenCalledTimes(1);
  });

  it('never asks for documents when the client has no EB-3 case', async () => {
    const docs = vi.fn(noDocs);
    mount(async () => ready([]), docs);
    await waitFor(() => expect(screen.getByTestId('status').textContent).toBe('ready'));
    expect(docs).not.toHaveBeenCalled();
    expect(screen.getByTestId('docs').textContent).toBe('idle');
  });

  it('keeps the portal working when documents fail, and reloads them on request', async () => {
    const docs = vi.fn(async (): Promise<DocumentsState> => ({ status: 'error' }));
    mount(async () => ready(['e1']), docs);
    await waitFor(() => expect(screen.getByTestId('docs').textContent).toBe('error'));
    expect(screen.getByTestId('status').textContent).toBe('ready');
    docs.mockResolvedValueOnce({ status: 'ready', cases: [] });
    fireEvent.click(screen.getByText('reload docs'));
    await waitFor(() => expect(screen.getByTestId('docs').textContent).toBe('ready'));
    expect(docs).toHaveBeenCalledTimes(2);
  });

  it('reloads quietly from ready: never shows loading, ends with the new data', async () => {
    const docs = vi.fn(async (): Promise<DocumentsState> => ({ status: 'ready', cases: [] }));
    mount(async () => ready(['e1']), docs);
    await waitFor(() => expect(screen.getByTestId('docs').textContent).toBe('ready'));
    const seen: string[] = [];
    const watch = new MutationObserver(() => seen.push(screen.getByTestId('docs').textContent ?? ''));
    watch.observe(screen.getByTestId('docs'), { childList: true, characterData: true, subtree: true });
    docs.mockResolvedValueOnce({ status: 'ready', cases: [{ eb3_case_id: 'e1', people: [], requests: [] }] });
    fireEvent.click(screen.getByText('reload docs'));
    await waitFor(() => expect(screen.getByTestId('docs-case').textContent).toBe('e1'));
    watch.disconnect();
    expect(seen).not.toContain('loading');
    expect(docs).toHaveBeenCalledTimes(2);
  });

  it('keeps the old documents when a reload from ready fails', async () => {
    const docs = vi.fn(async (): Promise<DocumentsState> => ({ status: 'ready', cases: [{ eb3_case_id: 'e1', people: [], requests: [] }] }));
    mount(async () => ready(['e1']), docs);
    await waitFor(() => expect(screen.getByTestId('docs-case').textContent).toBe('e1'));
    docs.mockResolvedValueOnce({ status: 'error' });
    fireEvent.click(screen.getByText('reload docs'));
    await waitFor(() => expect(docs).toHaveBeenCalledTimes(2));
    await new Promise((r) => setTimeout(r, 0));
    expect(screen.getByTestId('docs').textContent).toBe('ready');
    expect(screen.getByTestId('docs-case').textContent).toBe('e1');
  });

  it('loads the family for EB-3 clients and picks the selected case', async () => {
    const familyLoader = vi.fn(async (): Promise<FamilyState> => ({
      status: 'ready',
      cases: [{ eb3_case_id: 'e2', stage: 'nvc', people: [], requests: [] }],
    }));
    mount(async () => ready(['e1', 'e2']), noDocs, familyLoader);
    await waitFor(() => expect(screen.getByTestId('fam').textContent).toBe('ready'));
    expect(screen.getByTestId('fam-case').textContent).toBe('none');
    fireEvent.click(screen.getByText('pick'));
    expect(screen.getByTestId('fam-case').textContent).toBe('e2');
    expect(familyLoader).toHaveBeenCalledTimes(1);
  });

  it('keeps ready family data when a quiet reload fails', async () => {
    const familyLoader = vi.fn<() => Promise<FamilyState>>()
      .mockResolvedValueOnce({ status: 'ready', cases: [] })
      .mockResolvedValueOnce({ status: 'error' });
    mount(async () => ready(['e1']), noDocs, familyLoader);
    await waitFor(() => expect(screen.getByTestId('fam').textContent).toBe('ready'));
    fireEvent.click(screen.getByText('reload family'));
    await waitFor(() => expect(familyLoader).toHaveBeenCalledTimes(2));
    await new Promise((r) => setTimeout(r, 0));
    expect(screen.getByTestId('fam').textContent).toBe('ready');
  });

  it('never loads the family for a client without EB-3', async () => {
    const familyLoader = vi.fn(noFamily);
    mount(async () => ready([]), noDocs, familyLoader);
    await waitFor(() => expect(screen.getByTestId('status').textContent).toBe('ready'));
    expect(familyLoader).not.toHaveBeenCalled();
    expect(screen.getByTestId('fam').textContent).toBe('idle');
  });

  it('refuses to be used outside its provider', () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
    expect(() => render(<Probe />)).toThrow('usePortalData must be used inside PortalDataProvider');
    spy.mockRestore();
  });

  it('loads unread counts for EB-3 clients, reloads on demand and keeps counts when a reload fails', async () => {
    const unreadLoader = vi.fn<() => Promise<Record<string, number> | null>>()
      .mockResolvedValueOnce({ e1: 2 })
      .mockResolvedValueOnce(null);
    mount(async () => ready(['e1']), noDocs, noFamily, unreadLoader);
    await waitFor(() => expect(screen.getByTestId('unread').textContent).toBe('{"e1":2}'));
    fireEvent.click(screen.getByText('reload unread'));
    await waitFor(() => expect(unreadLoader).toHaveBeenCalledTimes(2));
    expect(screen.getByTestId('unread').textContent).toBe('{"e1":2}');
  });

  it('does not ask for unread counts without an EB-3 case', async () => {
    const unreadLoader = vi.fn(async () => ({}));
    mount(async () => ready([]), noDocs, noFamily, unreadLoader);
    await waitFor(() => expect(screen.getByTestId('status').textContent).toBe('ready'));
    expect(unreadLoader).not.toHaveBeenCalled();
  });
});

describe('job unread counts', () => {
  function JobProbe() {
    const { jobUnread, reloadUnread } = usePortalData();
    return (
      <div>
        <p data-testid="job-unread">{JSON.stringify(jobUnread)}</p>
        <button onClick={reloadUnread}>reload unread</button>
      </div>
    );
  }
  const withJobs: PortalState = {
    status: 'ready',
    notice: null,
    data: { ...EMPTY_PORTAL, jobs: [{ id: 'j1', service_type: 'business', template_key: null, title_en: null, title_vi: null, status: 'open', updated_at: '2026-12-01T00:00:00Z', steps: [] }] },
  };

  it('loads job unread counts for clients with jobs and reloads them with the EB-3 counts', async () => {
    const jobUnreadLoader = vi.fn<() => Promise<Record<string, number> | null>>().mockResolvedValueOnce({ j1: 2 }).mockResolvedValueOnce({ j1: 0 });
    render(<PortalDataProvider loader={async () => withJobs} documentsLoader={noDocs} familyLoader={noFamily} unreadLoader={noUnread} jobUnreadLoader={jobUnreadLoader} profileLoader={noProfile}><JobProbe /></PortalDataProvider>);
    await waitFor(() => expect(screen.getByTestId('job-unread').textContent).toBe('{"j1":2}'));
    fireEvent.click(screen.getByText('reload unread'));
    await waitFor(() => expect(screen.getByTestId('job-unread').textContent).toBe('{"j1":0}'));
  });

  it('does not ask for job counts when the client has no jobs, and keeps counts when a reload fails', async () => {
    const none = vi.fn(async () => ({}));
    render(<PortalDataProvider loader={async () => ready([])} documentsLoader={noDocs} familyLoader={noFamily} unreadLoader={noUnread} jobUnreadLoader={none} profileLoader={noProfile}><JobProbe /></PortalDataProvider>);
    await waitFor(() => expect(screen.getByTestId('job-unread').textContent).toBe('{}'));
    expect(none).not.toHaveBeenCalled();
    cleanup();
    const flaky = vi.fn<() => Promise<Record<string, number> | null>>().mockResolvedValueOnce({ j1: 1 }).mockResolvedValueOnce(null);
    render(<PortalDataProvider loader={async () => withJobs} documentsLoader={noDocs} familyLoader={noFamily} unreadLoader={noUnread} jobUnreadLoader={flaky} profileLoader={noProfile}><JobProbe /></PortalDataProvider>);
    await waitFor(() => expect(screen.getByTestId('job-unread').textContent).toBe('{"j1":1}'));
    fireEvent.click(screen.getByText('reload unread'));
    await waitFor(() => expect(flaky).toHaveBeenCalledTimes(2));
    expect(screen.getByTestId('job-unread').textContent).toBe('{"j1":1}');
  });

  function DocsProbe() {
    const { jobDocsDue, reloadJobDocsDue } = usePortalData();
    return (
      <div>
        <p data-testid="docs-due">{JSON.stringify(jobDocsDue)}</p>
        <button onClick={reloadJobDocsDue}>reload job docs</button>
      </div>
    );
  }

  it('loads document counts for clients with jobs, reloads on request and keeps them when a reload fails', async () => {
    const loader = vi.fn<() => Promise<Record<string, number> | null>>().mockResolvedValueOnce({ j1: 2 }).mockResolvedValueOnce(null).mockResolvedValueOnce({ j1: 0 });
    render(<PortalDataProvider loader={async () => withJobs} documentsLoader={noDocs} familyLoader={noFamily} unreadLoader={noUnread} jobUnreadLoader={async () => ({})} jobDocsLoader={loader} profileLoader={noProfile}><DocsProbe /></PortalDataProvider>);
    await waitFor(() => expect(screen.getByTestId('docs-due').textContent).toBe('{"j1":2}'));
    fireEvent.click(screen.getByText('reload job docs'));
    await waitFor(() => expect(loader).toHaveBeenCalledTimes(2));
    expect(screen.getByTestId('docs-due').textContent).toBe('{"j1":2}');
    fireEvent.click(screen.getByText('reload job docs'));
    await waitFor(() => expect(screen.getByTestId('docs-due').textContent).toBe('{"j1":0}'));
  });

  it('does not ask for document counts when the client has no jobs', async () => {
    const loader = vi.fn(async () => ({}));
    render(<PortalDataProvider loader={async () => ready([])} documentsLoader={noDocs} familyLoader={noFamily} unreadLoader={noUnread} jobUnreadLoader={async () => ({})} jobDocsLoader={loader} profileLoader={noProfile}><DocsProbe /></PortalDataProvider>);
    await waitFor(() => expect(screen.getByTestId('docs-due').textContent).toBe('{}'));
    expect(loader).not.toHaveBeenCalled();
  });
});
