import { describe, expect, it } from 'vitest';
import { PORTAL_COPY } from './copy';
import { SERVICES_PAGE_COPY } from './services-copy';

describe('SERVICES_PAGE_COPY', () => {
  it('is wired into PORTAL_COPY for both locales', () => {
    expect(PORTAL_COPY.en.servicesPage).toBe(SERVICES_PAGE_COPY.en);
    expect(PORTAL_COPY.vi.servicesPage).toBe(SERVICES_PAGE_COPY.vi);
  });

  it('has the same keys in both locales', () => {
    expect(Object.keys(SERVICES_PAGE_COPY.vi).sort()).toEqual(Object.keys(SERVICES_PAGE_COPY.en).sort());
  });

  it('uses the agreed labels and keeps the old services heading', () => {
    expect(SERVICES_PAGE_COPY.en.nav).toBe('Services');
    expect(SERVICES_PAGE_COPY.vi.nav).toBe('Dịch vụ');
    expect(SERVICES_PAGE_COPY.en.empty).toBe('You have no other services with Manna yet.');
    expect(SERVICES_PAGE_COPY.en.notFound).toBe('This service was not found.');
    expect(SERVICES_PAGE_COPY.en.viewDetails).toBe('View details');
    expect(SERVICES_PAGE_COPY.vi.viewDetails).toBe('Xem chi tiết');
    expect(PORTAL_COPY.en.services).toBe('Your services');
  });

  it('formats the callout and the done date', () => {
    expect(SERVICES_PAGE_COPY.en.waitingOnYou('Send passport')).toBe('Waiting on you: Send passport');
    expect(SERVICES_PAGE_COPY.vi.waitingOnYou('Gửi passport')).toBe('Đang chờ bạn: Gửi passport');
    expect(SERVICES_PAGE_COPY.en.doneOn('Dec 3, 2026')).toBe('Done on Dec 3, 2026');
    expect(SERVICES_PAGE_COPY.vi.doneOn('03/12/2026')).toBe('Xong ngày 03/12/2026');
  });

  it('has the messages heading and the new-message count', () => {
    expect(SERVICES_PAGE_COPY.en.messagesHeading).toBe('Messages with Manna');
    expect(SERVICES_PAGE_COPY.vi.messagesHeading).toBe('Tin nhắn với Manna');
    expect(SERVICES_PAGE_COPY.en.newMessages(1)).toBe('1 new message');
    expect(SERVICES_PAGE_COPY.en.newMessages(3)).toBe('3 new messages');
    expect(SERVICES_PAGE_COPY.vi.newMessages(3)).toBe('3 tin nhắn mới');
  });
});
