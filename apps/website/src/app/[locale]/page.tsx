import type { Locale } from "@/lib/i18n/config";
import { getDictionary } from "@/lib/i18n/get-dictionary";
import { localeAlternates } from "@/lib/seo/alternates";
import HeroSection from "@/components/home/HeroSection";
import ServicesOverview from "@/components/home/ServicesOverview";
import WhyManna from "@/components/home/WhyManna";
import HowItWorks from "@/components/home/HowItWorks";
import ContactStrip from "@/components/home/ContactStrip";
import FeaturedPosts from "@/components/home/FeaturedPosts";

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  const dictionary = await getDictionary(locale as Locale);
  return {
    title: {
      absolute: locale === "vi"
        ? "Manna One Solution (Manna): hồ sơ di trú, thuế, bảo hiểm"
        : "Manna One Solution (Manna): immigration forms, taxes, insurance",
    },
    description: dictionary.hero_desc,
    alternates: localeAlternates(locale as Locale, ""),
  };
}

export default async function HomePage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  const dictionary = await getDictionary(locale as Locale);

  return (
    <>
      <HeroSection dictionary={dictionary} locale={locale as Locale} />
      <ServicesOverview dictionary={dictionary} locale={locale as Locale} />
      <WhyManna dictionary={dictionary} />
      <HowItWorks dictionary={dictionary} />
      <FeaturedPosts locale={locale as Locale} />
      <ContactStrip dictionary={dictionary} locale={locale as Locale} />
    </>
  );
}
