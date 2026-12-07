import { describe, expect, it } from 'vitest';
import { PORTAL_COPY } from './copy';
import { MESSAGES_COPY } from './messages-copy';

describe('MESSAGES_COPY', () => {
  it('is wired into PORTAL_COPY for both locales', () => {
    expect(PORTAL_COPY.en.messages).toBe(MESSAGES_COPY.en);
    expect(PORTAL_COPY.vi.messages).toBe(MESSAGES_COPY.vi);
  });

  it('has the same keys in both locales', () => {
    const keys = (o: object): string[] => Object.entries(o).flatMap(([k, v]) => (v && typeof v === 'object' ? keys(v).map((s) => `${k}.${s}`) : [k])).sort();
    expect(keys(MESSAGES_COPY.vi)).toEqual(keys(MESSAGES_COPY.en));
  });

  it('formats counts and titles', () => {
    expect(MESSAGES_COPY.en.unreadLabel(3)).toBe('3 unread');
    expect(MESSAGES_COPY.vi.unreadLabel(3)).toBe('3 tin chưa đọc');
    expect(MESSAGES_COPY.en.staffName('Chris')).toBe('Chris · Manna');
    expect(MESSAGES_COPY.en.charsLeft(12)).toBe('12 characters left');
    expect(MESSAGES_COPY.en.activity.documentApproved('Passport')).toBe('Passport approved');
    expect(MESSAGES_COPY.vi.activity.familyResolved('Bao Tran')).toBe('Manna đã cập nhật thông tin của Bao Tran');
  });

  it('never promises a time or an estimate', () => {
    const forbidden = /within|weeks?|months?|estimat|guarantee|khoảng|tuần|tháng|dự kiến|đảm bảo/i;
    for (const locale of ['vi', 'en'] as const) {
      const c = MESSAGES_COPY[locale];
      const a = c.activity;
      const samples = [
        JSON.stringify(c), c.unreadLabel(2), c.staffName('A'), c.charsLeft(5), a.stage('x'), a.milestone('x'), a.documentRequested('x'),
        a.documentShared('x'), a.documentUploaded('x'), a.documentApproved('x'), a.documentActionRequired('x'), a.familyResolved('x'),
      ];
      for (const s of samples) expect(s, `${locale}: ${s}`).not.toMatch(forbidden);
    }
  });
});
