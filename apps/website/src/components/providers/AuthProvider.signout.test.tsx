// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { useState } from 'react';

const sb = vi.hoisted(() => ({ signOut: vi.fn() }));
vi.mock('@/lib/supabase', () => ({
  supabase: {
    auth: {
      onAuthStateChange: () => ({ data: { subscription: { unsubscribe: () => {} } } }),
      signOut: sb.signOut,
    },
  },
}));

import { AuthProvider, useAuth } from './AuthProvider';
import { LOCALE_CHECK_KEY } from '@/lib/portal/profile';

function Probe() {
  const auth = useAuth();
  const [done, setDone] = useState(false);
  return (
    <button onClick={async () => { try { await auth.signOut(); } catch { /* expected in the failure test */ } setDone(true); }}>{done ? 'done' : 'go'}</button>
  );
}

afterEach(() => {
  cleanup();
  sb.signOut.mockReset();
  sessionStorage.clear();
});

describe('AuthProvider signOut', () => {
  it('clears the once-per-session locale flag', async () => {
    sb.signOut.mockResolvedValue({ error: null });
    sessionStorage.setItem(LOCALE_CHECK_KEY, '1');
    render(<AuthProvider><Probe /></AuthProvider>);
    fireEvent.click(screen.getByText('go'));
    await screen.findByText('done');
    expect(sessionStorage.getItem(LOCALE_CHECK_KEY)).toBeNull();
  });

  it('clears it even when the Supabase sign-out throws', async () => {
    sb.signOut.mockRejectedValue(new Error('network'));
    sessionStorage.setItem(LOCALE_CHECK_KEY, '1');
    render(<AuthProvider><Probe /></AuthProvider>);
    fireEvent.click(screen.getByText('go'));
    await screen.findByText('done');
    expect(sessionStorage.getItem(LOCALE_CHECK_KEY)).toBeNull();
  });
});
