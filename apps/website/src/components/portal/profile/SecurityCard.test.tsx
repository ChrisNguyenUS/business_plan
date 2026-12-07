// apps/website/src/components/portal/profile/SecurityCard.test.tsx
// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { SecurityCard } from './SecurityCard';
import { PROFILE_COPY } from '@/lib/portal/profile-copy';

const sendPasswordReset = vi.fn();
const push = vi.fn();
vi.mock('@/lib/supabase', () => ({ supabase: {} }));
vi.mock('@/lib/portal/profile', async (orig) => ({ ...(await orig<typeof import('@/lib/portal/profile')>()), sendPasswordReset: (...a: unknown[]) => sendPasswordReset(...a) }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push }) }));

const text = PROFILE_COPY.en;
const view = (methods: { password: boolean; google: boolean }, onSignOut = vi.fn()) =>
  render(<SecurityCard email="b@x.com" methods={methods} locale="en" text={text} onSignOut={onSignOut} />);

beforeEach(() => {
  sendPasswordReset.mockReset();
  push.mockReset();
});
afterEach(cleanup);

describe('SecurityCard', () => {
  it('shows the sign-in email and the password method with a reset button', () => {
    view({ password: true, google: false });
    expect(screen.getByText('b@x.com')).toBeTruthy();
    expect(screen.getByText('Email and password')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Send me a password reset link' })).toBeTruthy();
    expect(screen.queryByText(text.googleNote)).toBeNull();
  });

  it('Google-only accounts get the note, not the button', () => {
    view({ password: false, google: true });
    expect(screen.getByText('Google')).toBeTruthy();
    expect(screen.getByText(text.googleNote)).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Send me a password reset link' })).toBeNull();
  });

  it('accounts with both show both methods and the button', () => {
    view({ password: true, google: true });
    expect(screen.getByText('Google, Email and password')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Send me a password reset link' })).toBeTruthy();
  });

  it('sends the reset link once and confirms', async () => {
    let resolve: (v: unknown) => void = () => {};
    sendPasswordReset.mockReturnValue(new Promise((r) => { resolve = r; }));
    view({ password: true, google: false });
    const button = screen.getByRole('button', { name: 'Send me a password reset link' });
    fireEvent.click(button);
    expect((button as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(button);
    expect(sendPasswordReset).toHaveBeenCalledTimes(1);
    expect(sendPasswordReset).toHaveBeenCalledWith('b@x.com', 'en');
    await act(async () => resolve({ ok: true }));
    expect(await screen.findByText('Check your email.')).toBeTruthy();
  });

  it('shows a localized error when the reset fails', async () => {
    sendPasswordReset.mockResolvedValueOnce({ ok: false, message: 'Too many requests' });
    view({ password: true, google: false });
    fireEvent.click(screen.getByRole('button', { name: 'Send me a password reset link' }));
    expect((await screen.findByRole('alert')).textContent).toBe(text.resetFailed);
    sendPasswordReset.mockResolvedValueOnce({ ok: false, message: '' });
    fireEvent.click(screen.getByRole('button', { name: 'Send me a password reset link' }));
    await waitFor(() => expect(screen.getByRole('alert').textContent).toBe(text.resetFailed));
    expect(sendPasswordReset).toHaveBeenCalledTimes(2);
  });

  it('drops the success line when a later reset fails', async () => {
    sendPasswordReset.mockResolvedValueOnce({ ok: true });
    view({ password: true, google: false });
    fireEvent.click(screen.getByRole('button', { name: 'Send me a password reset link' }));
    expect(await screen.findByText('Check your email.')).toBeTruthy();
    sendPasswordReset.mockResolvedValueOnce({ ok: false, message: '' });
    fireEvent.click(screen.getByRole('button', { name: 'Send me a password reset link' }));
    expect((await screen.findByRole('alert')).textContent).toBe(text.resetFailed);
    expect(screen.queryByText('Check your email.')).toBeNull();
  });

  it('signs out and goes to the login page', async () => {
    const onSignOut = vi.fn(async () => {});
    view({ password: true, google: false }, onSignOut);
    fireEvent.click(screen.getByRole('button', { name: 'Sign out' }));
    await waitFor(() => expect(push).toHaveBeenCalledWith('/en/login'));
    expect(onSignOut).toHaveBeenCalledTimes(1);
  });
});
