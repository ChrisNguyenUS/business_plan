// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { eb3Case } from './test-fixtures';

const rpc = vi.fn();
const resetPasswordForEmail = vi.fn();
vi.mock('@/lib/supabase', () => ({ supabase: { rpc: (...a: unknown[]) => rpc(...a), auth: { resetPasswordForEmail: (...a: unknown[]) => resetPasswordForEmail(...a) } } }));

import {
  checkPhone, fullName, loadProfile, parseProfile, profileRequestCase, profileRequestTarget, saveLanguage, savePhone, sendPasswordReset, signInMethods, swapLocale,
} from './profile';

beforeEach(() => {
  rpc.mockReset();
  resetPasswordForEmail.mockReset();
  vi.spyOn(console, 'error').mockImplementation(() => {});
});

const row = { first_name: 'Bao', middle_name: null, last_name: 'Tran', email: 'b@x.com', phone: '713 555 1234', preferred_language: 'en' as const };

describe('parseProfile', () => {
  it('keeps the six fields and drops anything else', () => {
    expect(parseProfile({ ...row, ssn: '123', a_number: 'A1' })).toEqual(row);
  });
  it('returns null for null or non-objects and nulls bad values', () => {
    expect(parseProfile(null)).toBeNull();
    expect(parseProfile('x')).toBeNull();
    expect(parseProfile({ ...row, preferred_language: 'fr', phone: 5 })).toEqual({ ...row, preferred_language: null, phone: null });
  });
  it('joins the full name without gaps', () => {
    expect(fullName({ ...row, middle_name: 'Van' })).toBe('Bao Van Tran');
    expect(fullName(row)).toBe('Bao Tran');
  });
});

describe('checkPhone', () => {
  it('accepts common formats and trims', () => {
    expect(checkPhone(' (713) 555-1234 ')).toEqual({ ok: true, value: '(713) 555-1234' });
    expect(checkPhone('+1 713.555.1234')).toEqual({ ok: true, value: '+1 713.555.1234' });
    expect(checkPhone('5551234')).toEqual({ ok: true, value: '5551234' });
  });
  it('refuses letters, too few or too many digits, and over 30 characters', () => {
    expect(checkPhone('713-555-CALL').ok).toBe(false);
    expect(checkPhone('555123').ok).toBe(false);
    expect(checkPhone('1234567890123456').ok).toBe(false);
    // 31 characters but only 10 digits: refused for length alone.
    expect(checkPhone('713' + ' -'.repeat(10) + ' 5551234').ok).toBe(false);
    expect(checkPhone('').ok).toBe(false);
  });
});

describe('server calls', () => {
  it('loads the profile, null when there is no client record, error on failure', async () => {
    rpc.mockResolvedValueOnce({ data: row, error: null });
    expect(await loadProfile()).toEqual({ status: 'ready', profile: row });
    rpc.mockResolvedValueOnce({ data: null, error: null });
    expect(await loadProfile()).toEqual({ status: 'ready', profile: null });
    rpc.mockResolvedValueOnce({ data: null, error: { code: 'X' } });
    expect(await loadProfile()).toEqual({ status: 'error' });
    expect(rpc).toHaveBeenCalledWith('portal_my_profile');
  });

  it('saves the phone and maps errors', async () => {
    rpc.mockResolvedValueOnce({ data: '713 555 1234', error: null });
    expect(await savePhone('713 555 1234')).toEqual({ ok: true, phone: '713 555 1234' });
    expect(rpc).toHaveBeenLastCalledWith('portal_update_my_phone', { p_phone: '713 555 1234' });
    rpc.mockResolvedValueOnce({ data: null, error: { code: '22023' } });
    expect(await savePhone('713 555 1234')).toEqual({ ok: false, reason: 'invalid' });
    rpc.mockRejectedValueOnce(new Error('net'));
    expect(await savePhone('713 555 1234')).toEqual({ ok: false, reason: 'failed' });
  });

  it('refuses an invalid phone without calling the server', async () => {
    expect(await savePhone('abc')).toEqual({ ok: false, reason: 'invalid' });
    expect(rpc).not.toHaveBeenCalled();
  });

  it('saves the language', async () => {
    rpc.mockResolvedValueOnce({ data: 'vi', error: null });
    expect(await saveLanguage('vi')).toBe(true);
    expect(rpc).toHaveBeenLastCalledWith('portal_set_my_language', { p_lang: 'vi' });
    rpc.mockResolvedValueOnce({ data: null, error: { code: '42501' } });
    expect(await saveLanguage('en')).toBe(false);
  });

  it('sends the reset link through the existing callback', async () => {
    resetPasswordForEmail.mockResolvedValueOnce({ error: null });
    expect(await sendPasswordReset('b@x.com', 'vi')).toEqual({ ok: true });
    expect(resetPasswordForEmail).toHaveBeenCalledWith('b@x.com', {
      redirectTo: `${window.location.origin}/api/auth/callback?next=${encodeURIComponent('/vi/reset-password')}`,
    });
    resetPasswordForEmail.mockResolvedValueOnce({ error: { message: 'Too many requests' } });
    expect(await sendPasswordReset('b@x.com', 'en')).toEqual({ ok: false, message: 'Too many requests' });
  });
});

describe('profileRequestCase', () => {
  const a = eb3Case({ id: 'a', stage: 'contract' });
  const b = eb3Case({ id: 'b', stage: 'cancelled' });
  const c = eb3Case({ id: 'c', stage: 'nvc' });
  it('uses the selected case unless it is cancelled', () => {
    expect(profileRequestCase(c, [a, b, c])?.id).toBe('c');
    expect(profileRequestCase(b, [b, a, c])?.id).toBe('a');
  });
  it('is null when every case is cancelled or there is none', () => {
    expect(profileRequestCase(b, [b])).toBeNull();
    expect(profileRequestCase(null, [])).toBeNull();
  });
});

describe('signInMethods', () => {
  it('reads Google and password from the identities', () => {
    expect(signInMethods({ identities: [{ provider: 'google' }] })).toEqual({ password: false, google: true });
    expect(signInMethods({ identities: [{ provider: 'email' }] })).toEqual({ password: true, google: false });
    expect(signInMethods({ identities: [{ provider: 'google' }, { provider: 'email' }] })).toEqual({ password: true, google: true });
    expect(signInMethods({ identities: [] })).toEqual({ password: true, google: false });
    expect(signInMethods(null)).toEqual({ password: true, google: false });
  });
});

describe('swapLocale', () => {
  it('replaces only the first segment', () => {
    expect(swapLocale('/vi/portal/messages', 'en')).toBe('/en/portal/messages');
    expect(swapLocale('/en/portal', 'vi')).toBe('/vi/portal');
  });
});

describe('profileRequestTarget', () => {
  const job = (id: string, status: 'open' | 'in_progress' | 'complete') => ({ id, status });

  it('prefers the open EB-3 case', () => {
    expect(profileRequestTarget(eb3Case({ id: 'e1', stage: 'contract' }), [eb3Case({ id: 'e1', stage: 'contract' })], [job('j1', 'open')])).toEqual({ kind: 'eb3', id: 'e1' });
  });

  it('falls back to the newest unfinished service, then the newest service', () => {
    expect(profileRequestTarget(null, [], [job('j9', 'complete'), job('j2', 'in_progress'), job('j1', 'open')])).toEqual({ kind: 'job', id: 'j2' });
    expect(profileRequestTarget(null, [], [job('j9', 'complete'), job('j8', 'complete')])).toEqual({ kind: 'job', id: 'j9' });
    const cancelled = eb3Case({ id: 'e1', stage: 'cancelled' });
    expect(profileRequestTarget(cancelled, [cancelled], [job('j1', 'complete')])).toEqual({ kind: 'job', id: 'j1' });
  });

  it('is null with nothing to write to', () => {
    expect(profileRequestTarget(null, [], [])).toBeNull();
  });
});
