import { describe, expect, it } from 'vitest';
import { PORTAL_COPY } from './copy';
import { FAMILY_COPY } from './family-copy';

describe('FAMILY_COPY', () => {
  it('is wired into PORTAL_COPY for both locales', () => {
    expect(PORTAL_COPY.en.family).toBe(FAMILY_COPY.en);
    expect(PORTAL_COPY.vi.family).toBe(FAMILY_COPY.vi);
  });

  it('formats ages, masked passports and dates', () => {
    expect(FAMILY_COPY.en.age(1)).toBe('1 year old');
    expect(FAMILY_COPY.en.age(2)).toBe('2 years old');
    expect(FAMILY_COPY.en.age(38)).toBe('38 years old');
    expect(FAMILY_COPY.vi.age(38)).toBe('38 tuổi');
    expect(FAMILY_COPY.en.passportMasked('4567')).toBe('••••4567');
    expect(FAMILY_COPY.vi.stillNeeds('số hộ chiếu')).toBe('Manna còn cần: số hộ chiếu');
  });

  it('never mentions CSPA', () => {
    expect(JSON.stringify(FAMILY_COPY)).not.toMatch(/cspa/i);
  });

  it('has the same keys in both locales', () => {
    const keys = (o: object): string[] => Object.entries(o).flatMap(([k, v]) => (v && typeof v === 'object' ? keys(v).map((s) => `${k}.${s}`) : [k])).sort();
    expect(keys(FAMILY_COPY.vi)).toEqual(keys(FAMILY_COPY.en));
  });
});
