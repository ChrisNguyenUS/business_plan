import { describe, expect, it } from 'vitest';
import { PORTAL_COPY } from './copy';
import { PROFILE_COPY } from './profile-copy';

describe('PROFILE_COPY', () => {
  it('is wired into PORTAL_COPY for both locales', () => {
    expect(PORTAL_COPY.en.profile).toBe(PROFILE_COPY.en);
    expect(PORTAL_COPY.vi.profile).toBe(PROFILE_COPY.vi);
  });

  it('has the same keys in both locales', () => {
    const keys = (o: object): string[] => Object.entries(o).flatMap(([k, v]) => (v && typeof v === 'object' ? keys(v).map((s) => `${k}.${s}`) : [k])).sort();
    expect(keys(PROFILE_COPY.vi)).toEqual(keys(PROFILE_COPY.en));
  });

  it('does not reuse the portal home title as the nav label', () => {
    expect(PROFILE_COPY.vi.nav).toBe('Thông tin của tôi');
    expect(PROFILE_COPY.vi.nav).not.toBe(PORTAL_COPY.vi.title);
    expect(PROFILE_COPY.en.nav).toBe('My profile');
  });

  it('prefixes change requests so staff know what they are', () => {
    expect(PROFILE_COPY.en.requestBody('name', 'Bao Tran')).toBe('Name change request: Bao Tran');
    expect(PROFILE_COPY.en.requestBody('email', 'b@x.com')).toBe('Email change request: b@x.com');
    expect(PROFILE_COPY.vi.requestBody('name', 'Bao Tran')).toBe('Yêu cầu đổi tên: Bao Tran');
  });
});
