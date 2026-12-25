import { describe, expect, it } from 'vitest';
import { bulletinMetadata, INDEXED_MONTHS, isIndexedMonth, sitemapArchiveMonths } from './seo';

// 30 ascending months: 2024-06 … 2026-11 (the same order listPublishedMonths returns).
const months = Array.from({ length: 30 }, (_, i) => {
  const d = new Date(Date.UTC(2024, 5 + i, 1));
  return d.toISOString().slice(0, 10);
});

describe('isIndexedMonth', () => {
  it('keeps the newest INDEXED_MONTHS months indexable', () => {
    expect(INDEXED_MONTHS).toBe(24);
    expect(isIndexedMonth(months.at(-1)!, months)).toBe(true);
    expect(isIndexedMonth(months.at(-24)!, months)).toBe(true);
  });

  it('drops older months from the index', () => {
    expect(isIndexedMonth(months.at(-25)!, months)).toBe(false);
    expect(isIndexedMonth(months[0], months)).toBe(false);
  });

  it('keeps everything when there are few months', () => {
    expect(isIndexedMonth(months[0], months.slice(0, 5))).toBe(true);
  });
});

describe('sitemapArchiveMonths', () => {
  it('lists the indexed months except the newest, which lives at /visa-bulletin', () => {
    const listed = sitemapArchiveMonths(months);
    expect(listed).toHaveLength(23);
    expect(listed).not.toContain(months.at(-1));
    expect(listed[0]).toBe(months.at(-24));
  });
});

describe('bulletinMetadata robots', () => {
  it('marks old archive months noindex but still followable', () => {
    expect(bulletinMetadata('en', months[0], true, false).robots).toEqual({ index: false, follow: true });
  });

  it('leaves recent months with the default robots', () => {
    expect(bulletinMetadata('vi', months.at(-2)!, true, true).robots).toBeUndefined();
  });
});
