import { notFound } from 'next/navigation';
import type { Metadata } from 'next';
import { isValidLocale, type Locale } from '@/lib/i18n/config';
import { getBulletinView } from '@/lib/visa-bulletin/public';
import { bulletinMetadata } from '@/lib/visa-bulletin/seo';
import BulletinPage from '@/components/visa-bulletin/BulletinPage';

type Props = { params: Promise<{ locale: string; month: string }> };

// Rendered on first request, then cached like the rest of the site (no build-time fan-out).
export async function generateStaticParams() {
  return [];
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
  return bulletinMetadata(locale, view.bulletin.month, view.bulletin.month !== view.months.at(-1));
}

export default async function VisaBulletinMonthPage({ params }: Props) {
  const { locale, view } = await load(params);
  return <BulletinPage locale={locale} view={view} archive />;
}
