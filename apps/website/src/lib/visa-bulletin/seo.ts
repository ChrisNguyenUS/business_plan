// Metadata + JSON-LD for the public Visa Bulletin pages.
import type { Metadata } from 'next';
import type { Locale } from '@/lib/i18n/config';
import { localeAlternates } from '@/lib/seo/alternates';
import { ORGANIZATION_ID } from '@/lib/seo/json-ld';
import { SITE_URL } from '@/lib/seo/site';
import { monthTitle, VB_COPY } from './copy';
import { monthKey } from './format';

export function pagePath(month: string | null): string {
  return month ? `/visa-bulletin/${monthKey(month)}` : '/visa-bulletin';
}

// Only the newest two years of bulletins are worth Google's crawl: older months are
// near-identical tables that ate 44% of the sitemap and left new posts "Discovered -
// currently not indexed". Older pages stay reachable (noindex, follow).
export const INDEXED_MONTHS = 24;

/** `months` ascending, as listPublishedMonths returns them. */
export function isIndexedMonth(month: string, months: string[]): boolean {
  return months.slice(-INDEXED_MONTHS).includes(month);
}

/** Archive months for the sitemap: the indexed ones minus the newest (it lives at /visa-bulletin). */
export function sitemapArchiveMonths(months: string[]): string[] {
  return months.slice(-INDEXED_MONTHS, -1);
}

export function bulletinMetadata(locale: Locale, month: string, archive: boolean, indexed = true): Metadata {
  const c = VB_COPY[locale];
  const title = c.metaTitle(monthTitle(month, locale));
  const description = c.metaDescription(monthTitle(month, locale));
  const path = pagePath(archive ? month : null);
  return {
    title,
    description,
    alternates: localeAlternates(locale, path),
    openGraph: { title, description, url: `/${locale}${path}`, images: ['/images/tools/visa-bulletin.webp'] },
    ...(indexed ? {} : { robots: { index: false, follow: true } }),
  };
}

export function bulletinJsonLd(locale: Locale, month: string, archive: boolean, sourceUrl: string | null) {
  const c = VB_COPY[locale];
  const url = `${SITE_URL}/${locale}${pagePath(archive ? month : null)}`;
  const name = `${c.title} ${monthTitle(month, locale)}`;
  const graph: Array<Record<string, unknown>> = [
    {
      '@type': 'BreadcrumbList',
      itemListElement: [
        { '@type': 'ListItem', position: 1, name: c.home, item: `${SITE_URL}/${locale}` },
        { '@type': 'ListItem', position: 2, name: c.title, item: `${SITE_URL}/${locale}/visa-bulletin` },
        ...(archive ? [{ '@type': 'ListItem', position: 3, name: monthTitle(month, locale), item: url }] : []),
      ],
    },
    {
      '@type': 'Dataset',
      name,
      description: c.metaDescription(monthTitle(month, locale)),
      url,
      inLanguage: locale,
      temporalCoverage: monthKey(month),
      isBasedOn: sourceUrl ?? undefined,
      creator: { '@type': 'GovernmentOrganization', name: 'U.S. Department of State' },
      publisher: { '@id': ORGANIZATION_ID },
      isAccessibleForFree: true,
    },
  ];
  if (!archive) {
    graph.push({
      '@type': 'FAQPage',
      mainEntity: c.faq.map((f) => ({ '@type': 'Question', name: f.q, acceptedAnswer: { '@type': 'Answer', text: f.a } })),
    });
  }
  return { '@context': 'https://schema.org', '@graph': graph };
}
