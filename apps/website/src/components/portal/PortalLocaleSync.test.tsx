// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render } from '@testing-library/react';
import { PortalLocaleSync } from './PortalLocaleSync';
import { LOCALE_CHECK_KEY, type ProfileState } from '@/lib/portal/profile';

vi.mock('@/lib/supabase', () => ({ supabase: {} }));
let profile: ProfileState = { status: 'loading' };
let locale = 'vi';
let path = '/vi/portal/messages';
const replace = vi.fn();
vi.mock('./PortalDataProvider', () => ({ usePortalData: () => ({ profile }) }));
vi.mock('next/navigation', () => ({
  useParams: () => ({ locale }),
  usePathname: () => path,
  useRouter: () => ({ replace }),
}));

const withLang = (preferred_language: 'vi' | 'en' | null): ProfileState => ({
  status: 'ready',
  profile: { first_name: null, middle_name: null, last_name: null, email: null, phone: null, preferred_language },
});

beforeEach(() => {
  sessionStorage.clear();
  replace.mockReset();
  locale = 'vi';
  path = '/vi/portal/messages';
  window.history.replaceState(null, '', '/vi/portal/messages?case=e2');
});
afterEach(cleanup);

describe('PortalLocaleSync', () => {
  it('waits for the profile', () => {
    profile = { status: 'loading' };
    render(<PortalLocaleSync />);
    expect(replace).not.toHaveBeenCalled();
    expect(sessionStorage.getItem(LOCALE_CHECK_KEY)).toBeNull();
  });

  it('opens the portal in the saved language once, keeping the query', () => {
    profile = withLang('en');
    render(<PortalLocaleSync />);
    expect(replace).toHaveBeenCalledWith('/en/portal/messages?case=e2');
    expect(sessionStorage.getItem(LOCALE_CHECK_KEY)).toBe('1');
  });

  it('does not redirect again in the same session', () => {
    sessionStorage.setItem(LOCALE_CHECK_KEY, '1');
    profile = withLang('en');
    render(<PortalLocaleSync />);
    expect(replace).not.toHaveBeenCalled();
  });

  it('does nothing when the language matches or was never chosen, but marks the check done', () => {
    profile = withLang('vi');
    render(<PortalLocaleSync />);
    cleanup();
    sessionStorage.clear();
    profile = withLang(null);
    render(<PortalLocaleSync />);
    expect(replace).not.toHaveBeenCalled();
    expect(sessionStorage.getItem(LOCALE_CHECK_KEY)).toBe('1');
  });
});
