import { supabase } from '@/lib/supabase';
import type { PortalEb3, PortalJob } from './types';

export type PortalLanguage = 'vi' | 'en';

export interface PortalProfile {
  first_name: string | null;
  middle_name: string | null;
  last_name: string | null;
  email: string | null;
  phone: string | null;
  preferred_language: PortalLanguage | null;
}

export type ProfileState = { status: 'loading' } | { status: 'ready'; profile: PortalProfile | null } | { status: 'error' };

export const LOCALE_CHECK_KEY = 'manna.portal.localeChecked';
export const REQUEST_MAX = 500;

const str = (v: unknown): string | null => (typeof v === 'string' ? v : null);

/** Only the six fields the RPC promises; anything else is dropped. */
export function parseProfile(raw: unknown): PortalProfile | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const r = raw as Record<string, unknown>;
  const lang = r.preferred_language;
  return {
    first_name: str(r.first_name),
    middle_name: str(r.middle_name),
    last_name: str(r.last_name),
    email: str(r.email),
    phone: str(r.phone),
    preferred_language: lang === 'vi' || lang === 'en' ? lang : null,
  };
}

export function fullName(p: PortalProfile): string {
  return [p.first_name, p.middle_name, p.last_name].map((s) => s?.trim()).filter(Boolean).join(' ');
}

/** Mirrors portal_update_my_phone (030): ≤ 30 chars, digits and + ( ) . space -, 7–15 digits. */
export function checkPhone(raw: string): { ok: true; value: string } | { ok: false } {
  const value = raw.trim();
  const digits = value.replace(/[^0-9]/g, '').length;
  if (value.length > 30 || !/^[0-9+(). -]+$/.test(value) || digits < 7 || digits > 15) return { ok: false };
  return { ok: true, value };
}

export async function loadProfile(): Promise<ProfileState> {
  try {
    const res = await supabase.rpc('portal_my_profile');
    if (res.error) {
      console.error('portal_my_profile failed', res.error);
      return { status: 'error' };
    }
    return { status: 'ready', profile: parseProfile(res.data) };
  } catch (error) {
    console.error('portal_my_profile failed', error);
    return { status: 'error' };
  }
}

export async function savePhone(phone: string): Promise<{ ok: true; phone: string } | { ok: false; reason: 'invalid' | 'failed' }> {
  const checked = checkPhone(phone);
  if (!checked.ok) return { ok: false, reason: 'invalid' };
  try {
    const res = await supabase.rpc('portal_update_my_phone', { p_phone: checked.value });
    if (res.error || typeof res.data !== 'string') {
      if (res.error) console.error('portal_update_my_phone failed', res.error);
      return { ok: false, reason: res.error?.code === '22023' ? 'invalid' : 'failed' };
    }
    return { ok: true, phone: res.data };
  } catch (error) {
    console.error('portal_update_my_phone failed', error);
    return { ok: false, reason: 'failed' };
  }
}

export async function saveLanguage(lang: PortalLanguage): Promise<boolean> {
  try {
    const res = await supabase.rpc('portal_set_my_language', { p_lang: lang });
    if (res.error) {
      console.error('portal_set_my_language failed', res.error);
      return false;
    }
    return true;
  } catch (error) {
    console.error('portal_set_my_language failed', error);
    return false;
  }
}

/** Where a name/email change request goes: the picked case unless cancelled, else the most recently updated open one. */
export function profileRequestCase(selected: PortalEb3 | null, list: PortalEb3[]): PortalEb3 | null {
  if (selected && selected.stage !== 'cancelled') return selected;
  return list.find((c) => c.stage !== 'cancelled') ?? null;
}

export function signInMethods(user: { identities?: { provider: string }[] | null } | null): { password: boolean; google: boolean } {
  const providers = (user?.identities ?? []).map((i) => i.provider);
  const google = providers.includes('google');
  return { google, password: providers.includes('email') || !google };
}

/** Same redirect as ForgotPasswordModal: the auth callback, then /<locale>/reset-password. */
export async function sendPasswordReset(email: string, locale: string): Promise<{ ok: true } | { ok: false; message: string }> {
  try {
    const redirectTo = `${window.location.origin}/api/auth/callback?next=${encodeURIComponent(`/${locale}/reset-password`)}`;
    const { error } = await supabase.auth.resetPasswordForEmail(email, { redirectTo });
    if (error) return { ok: false, message: error.message || '' };
    return { ok: true };
  } catch (error) {
    console.error('resetPasswordForEmail failed', error);
    return { ok: false, message: '' };
  }
}

export function swapLocale(pathname: string, locale: PortalLanguage): string {
  return pathname.replace(/^\/[^/]+/, `/${locale}`);
}

export type RequestTarget = { kind: 'eb3' | 'job'; id: string };

/** Where a name/email change request goes: the open EB-3 case, else the most recently updated unfinished service, else the most recently updated service. */
export function profileRequestTarget(selected: PortalEb3 | null, eb3List: PortalEb3[], jobs: Pick<PortalJob, 'id' | 'status'>[]): RequestTarget | null {
  const eb3 = profileRequestCase(selected, eb3List);
  if (eb3) return { kind: 'eb3', id: eb3.id };
  const job = jobs.find((j) => j.status !== 'complete') ?? jobs[0];
  return job ? { kind: 'job', id: job.id } : null;
}
