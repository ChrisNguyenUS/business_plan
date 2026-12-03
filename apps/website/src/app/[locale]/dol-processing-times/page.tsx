import { notFound } from 'next/navigation';
import type { Metadata } from 'next';
import { isValidLocale, type Locale } from '@/lib/i18n/config';
import { getDolView } from '@/lib/dol-times/public';
import { dolJsonLd, dolMetadata } from '@/lib/dol-times/seo';
import { serializeJsonLd } from '@/lib/seo/json-ld';
import DolTimesPage from '@/components/dol-times/DolTimesPage';

type Props = { params: Promise<{ locale: string }> };

// No revalidate here: the [locale] layout's 86400 applies; publishing in the admin revalidates.
async function load(params: Props['params']) {
  const { locale } = await params;
  if (!isValidLocale(locale)) notFound();
  const view = await getDolView().catch(() => null);
  if (!view) notFound();
  return { locale: locale as Locale, view };
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale, view } = await load(params);
  return dolMetadata(locale, view.latest);
}

export default async function DolProcessingTimesPage({ params }: Props) {
  const { locale, view } = await load(params);
  return <DolTimesPage locale={locale} view={view} jsonLd={serializeJsonLd(dolJsonLd(locale, view.latest))} />;
}
