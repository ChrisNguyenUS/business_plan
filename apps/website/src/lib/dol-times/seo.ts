// Metadata + JSON-LD for the public DOL processing times page (spec 2026-12-02 §9).
import type { Metadata } from 'next';
import type { Locale } from '@/lib/i18n/config';
import { localeAlternates } from '@/lib/seo/alternates';
import { ORGANIZATION_ID } from '@/lib/seo/json-ld';
import { SITE_URL } from '@/lib/seo/site';
import { DOL_COPY } from './copy';
import { permRangeDays } from './estimate';
import { addMonthsYm, monthLabel, ymOf } from './format';
import type { DolSnapshot } from './types';

export const DOL_PATH = '/dol-processing-times';
const DOL_SOURCE = 'https://flag.dol.gov/processingtimes';
const OG_IMAGE = '/images/tools/case-processing-times.webp';

/** DOL posts data "as of" the end of a month in the first work week of the next one: 10/31 data is the November update. */
function updateMonth(s: DolSnapshot, locale: Locale): string {
  return monthLabel(addMonthsYm(ymOf(s.permAsOf), 1), locale);
}

function description(locale: Locale, s: DolSnapshot): string {
  const { min, max } = permRangeDays(s);
  const pwd = s.pwdQueues.find((q) => q.queue === 'PERM')?.oews;
  if (locale === 'vi') {
    return `PERM hiện mất khoảng ${min}–${max} ngày${pwd ? `; PWD đang xét hồ sơ nộp ${monthLabel(pwd, 'vi')}` : ''}. Ước tính khi nào hồ sơ có kết quả và cách tra trạng thái trên FLAG.`;
  }
  return `PERM currently takes about ${min}–${max} days${pwd ? `; PWD is working on requests filed in ${monthLabel(pwd, 'en')}` : ''}. Estimate when your case will be decided and how to check it on FLAG.`;
}

export function dolMetadata(locale: Locale, s: DolSnapshot): Metadata {
  const m = updateMonth(s, locale);
  // The [locale] layout's title template appends "| Manna One Solution".
  const title = locale === 'vi' ? `Thời gian xử lý PERM và PWD ${m}` : `PERM & PWD processing times, ${m}`;
  const desc = description(locale, s);
  return {
    title,
    description: desc,
    alternates: localeAlternates(locale, DOL_PATH),
    openGraph: { title, description: desc, url: `/${locale}${DOL_PATH}`, images: [OG_IMAGE] },
  };
}

export function dolJsonLd(locale: Locale, s: DolSnapshot) {
  const c = DOL_COPY[locale];
  const url = `${SITE_URL}/${locale}${DOL_PATH}`;
  return {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'BreadcrumbList',
        itemListElement: [
          { '@type': 'ListItem', position: 1, name: c.home, item: `${SITE_URL}/${locale}` },
          { '@type': 'ListItem', position: 2, name: c.title, item: url },
        ],
      },
      {
        '@type': 'WebApplication',
        name: c.metaTitleShort,
        url,
        applicationCategory: 'UtilityApplication',
        operatingSystem: 'Any',
        inLanguage: locale,
        isAccessibleForFree: true,
        offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD' },
        publisher: { '@id': ORGANIZATION_ID },
      },
      {
        '@type': 'Dataset',
        name: `${c.metaTitleShort} — ${updateMonth(s, locale)}`,
        description: description(locale, s),
        url,
        inLanguage: locale,
        dateModified: s.permAsOf,
        isBasedOn: DOL_SOURCE,
        creator: { '@type': 'GovernmentOrganization', name: 'U.S. Department of Labor' },
        publisher: { '@id': ORGANIZATION_ID },
        isAccessibleForFree: true,
      },
      {
        '@type': 'FAQPage',
        mainEntity: c.faq.map((f) => ({ '@type': 'Question', name: f.q, acceptedAnswer: { '@type': 'Answer', text: f.a } })),
      },
    ],
  };
}
