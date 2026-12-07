// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import ProfilePage from './page';
import type { PortalContextValue } from '@/components/portal/PortalDataProvider';
import { eb3Case } from '@/lib/portal/test-fixtures';
import { EMPTY_PORTAL } from '@/lib/portal/types';
import type { ProfileState } from '@/lib/portal/profile';

let ctx: PortalContextValue;
vi.mock('@/lib/supabase', () => ({ supabase: {} }));
vi.mock('@/components/portal/PortalDataProvider', () => ({ usePortalData: () => ctx }));
vi.mock('@/components/providers/AuthProvider', () => ({
  useAuth: () => ({ user: { email: 'b@x.com', identities: [{ provider: 'google' }] }, signOut: vi.fn() }),
}));
vi.mock('next/navigation', () => ({ useParams: () => ({ locale: 'en' }), usePathname: () => '/en/portal/profile', useRouter: () => ({ push: vi.fn(), replace: vi.fn() }) }));

afterEach(cleanup);

const context = (profile: ProfileState, over: Partial<PortalContextValue> = {}): PortalContextValue => {
  const eb3List = [eb3Case({ id: 'e1', stage: 'contract' })];
  return { state: { status: 'ready', data: { ...EMPTY_PORTAL, eb3: eb3List }, notice: null }, retry: () => {}, eb3List, selected: eb3List[0], selectCase: () => {}, documents: { status: 'idle' }, selectedDocuments: null, reloadDocuments: () => {}, family: { status: 'idle' }, selectedFamily: null, reloadFamily: () => {}, unread: {}, jobUnread: {}, reloadUnread: () => {}, jobDocsDue: {}, reloadJobDocsDue: () => {}, profile, reloadProfile: () => {}, ...over };
};
const row = { first_name: 'Bao', middle_name: null, last_name: 'Tran', email: 'b@x.com', phone: null, preferred_language: 'en' as const };

describe('ProfilePage', () => {
  it('shows the three cards for a client', () => {
    ctx = context({ status: 'ready', profile: row });
    render(<ProfilePage />);
    expect(screen.getByRole('heading', { level: 1, name: 'My profile' })).toBeTruthy();
    expect(screen.getByText('Contact details')).toBeTruthy();
    expect(screen.getByText('Language')).toBeTruthy();
    expect(screen.getByText('Sign-in & security')).toBeTruthy();
    expect(screen.getByText('You sign in with Google. Manage your password in your Google account.')).toBeTruthy();
  });

  it('lets a client with services only request a name change', () => {
    const jobs = [{ id: 'j1', service_type: 'business' as const, template_key: null, title_en: null, title_vi: null, status: 'open' as const, updated_at: '2026-12-01T00:00:00Z', steps: [] }];
    ctx = context({ status: 'ready', profile: row }, { eb3List: [], selected: null, state: { status: 'ready', data: { ...EMPTY_PORTAL, jobs }, notice: null } });
    render(<ProfilePage />);
    expect(screen.queryByText('Please contact Manna to update this.')).toBeNull();
    expect(screen.getAllByRole('button', { name: 'Request a change' }).length).toBe(2);
  });

  it('says the profile is not set up when there is no client record, but keeps sign-in & security', () => {
    ctx = context({ status: 'ready', profile: null });
    render(<ProfilePage />);
    expect(screen.getByText('Your profile is not set up yet. Please contact Manna.')).toBeTruthy();
    expect(screen.queryByText('Contact details')).toBeNull();
    expect(screen.getByText('Sign-in & security')).toBeTruthy();
  });

  it('retries after a load error', () => {
    const reloadProfile = vi.fn();
    ctx = context({ status: 'error' }, { reloadProfile });
    render(<ProfilePage />);
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(reloadProfile).toHaveBeenCalledTimes(1);
  });

  it('shows a spinner while loading', () => {
    ctx = context({ status: 'loading' });
    render(<ProfilePage />);
    expect(screen.queryByText('Contact details')).toBeNull();
  });
});
