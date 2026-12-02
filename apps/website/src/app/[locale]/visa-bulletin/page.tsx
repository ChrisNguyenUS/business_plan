import { notFound } from 'next/navigation';
import type { Metadata } from 'next';
import { isValidLocale, type Locale } from '@/lib/i18n/config';
import { getBulletinView } from '@/lib/visa-bulletin/public';
import { bulletinMetadata } from '@/lib/visa-bulletin/seo';
import BulletinPage from '@/components/visa-bulletin/BulletinPage';

type Props = { params: Promise<{ locale: string }> };

async function load(params: Props['params']) {
  const { locale } = await params;
  if (!isValidLocale(locale)) notFound();
  const view = await getBulletinView(null).catch(() => null);
  if (!view) notFound();
  return { locale: locale as Locale, view };
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale, view } = await load(params);
  return bulletinMetadata(locale, view.bulletin.month, false);
}

export default async function VisaBulletinLatestPage({ params }: Props) {
  const { locale, view } = await load(params);
  return <BulletinPage locale={locale} view={view} archive={false} />;
}
