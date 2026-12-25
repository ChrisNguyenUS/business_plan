import { notFound } from 'next/navigation';
import type { Metadata } from 'next';
import { isValidLocale, type Locale } from '@/lib/i18n/config';
import { getBulletinView, listPublishedMonths } from '@/lib/visa-bulletin/public';
import { monthKey } from '@/lib/visa-bulletin/format';
import { bulletinMetadata, isIndexedMonth } from '@/lib/visa-bulletin/seo';
import BulletinPage from '@/components/visa-bulletin/BulletinPage';

type Props = { params: Promise<{ locale: string; month: string }> };

// Every published month is built at deploy, so a click on the timeline is served from
// the cache instead of waiting on the database (~1s cold). Months published later
// render on first request. A database outage at build just skips the pre-render.
export async function generateStaticParams() {
  const months = await listPublishedMonths().catch(() => []);
  return months.map((m) => ({ month: monthKey(m) }));
}

async function load(params: Props['params']) {
  const { locale, month } = await params;
  if (!isValidLocale(locale) || !/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) notFound();
  const view = await getBulletinView(`${month}-01`).catch(() => null);
  if (!view) notFound();
  return { locale: locale as Locale, view };
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale, view } = await load(params);
  // The newest month also lives at /visa-bulletin; point its archive URL there.
  const { month } = view.bulletin;
  return bulletinMetadata(locale, month, month !== view.months.at(-1), isIndexedMonth(month, view.months));
}

export default async function VisaBulletinMonthPage({ params }: Props) {
  const { locale, view } = await load(params);
  return <BulletinPage locale={locale} view={view} archive />;
}
