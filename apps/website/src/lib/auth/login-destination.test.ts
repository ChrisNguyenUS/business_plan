import { describe, expect, it } from 'vitest';
import { loginDestination } from './login-destination';

describe('loginDestination', () => {
  it('sends admins to admin and clients to the portal', () => {
    expect(loginDestination('admin', 'vi', '/vi/portal/claim?token=x')).toBe('/vi/admin');
    expect(loginDestination('client', 'en', null)).toBe('/en/portal');
  });

  it('honors a same-site next for clients and refuses anything else', () => {
    expect(loginDestination('client', 'vi', '/vi/portal/claim?token=abc')).toBe('/vi/portal/claim?token=abc');
    expect(loginDestination('client', 'vi', '//evil.com')).toBe('/vi/portal');
    expect(loginDestination('client', 'vi', 'https://evil.com')).toBe('/vi/portal');
  });
});
