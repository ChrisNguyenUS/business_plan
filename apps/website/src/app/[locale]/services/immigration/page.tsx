import Link from "next/link";
import { ArrowRight, Calendar, CheckCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { Locale } from "@/lib/i18n/config";
import { getDictionary } from "@/lib/i18n/get-dictionary";
import { localeAlternates } from "@/lib/seo/alternates";
import { ORGANIZATION_ID, serializeJsonLd } from "@/lib/seo/json-ld";
import { SITE_URL } from "@/lib/seo/site";
import { tagPath } from "@/lib/blog/tags";

const PATH = "/services/immigration";

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  const d = await getDictionary(locale as Locale);
  return {
    title: d.immigration_meta_title,
    description: d.immigration_meta_desc,
    alternates: localeAlternates(locale as Locale, PATH),
  };
}

export default async function ImmigrationPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  const d = await getDictionary(locale as Locale);
  const immigrationOfferings = d.immigration_offerings ?? [];
  const jsonLd = [
    {
      "@context": "https://schema.org",
      "@type": "Service",
      name: d.immigration_meta_title,
      description: d.immigration_meta_desc,
      serviceType: "Immigration form preparation",
      provider: { "@type": "Organization", "@id": ORGANIZATION_ID, name: "Manna One Solution", url: SITE_URL },
      areaServed: { "@type": "Country", name: "United States" },
      url: `${SITE_URL}/${locale}${PATH}`,
    },
    {
      "@context": "https://schema.org",
      "@type": "FAQPage",
      mainEntity: d.immigration_faq.map((f) => ({
        "@type": "Question",
        name: f.q,
        acceptedAnswer: { "@type": "Answer", text: f.a },
      })),
    },
  ];

  return (
    <div className="py-16 lg:py-24">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: serializeJsonLd(jsonLd) }} />
      <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8">
        {/* Header */}
        <div className="mb-10">
          <h1 className="text-3xl lg:text-5xl font-bold text-charcoal mb-4">
            {d.immigration_h1}
          </h1>
          <p className="text-muted-foreground text-lg leading-relaxed max-w-2xl">
            {d.immigration_intro}
          </p>
          <p className="mt-4 max-w-2xl rounded-xl border border-border bg-muted/40 px-4 py-3 text-sm text-muted-foreground leading-relaxed">
            {d.immigration_scope_note}
          </p>
        </div>

        {/* Featured: EB-3 */}
        <Link
          href={`/${locale}/services/immigration/eb3`}
          className="group mb-12 flex flex-col sm:flex-row sm:items-center justify-between gap-4 rounded-2xl border border-primary bg-teal-light/60 p-6 transition-colors hover:bg-teal-light"
        >
          <div>
            <span className="inline-block rounded-full bg-primary text-white text-xs font-semibold px-2.5 py-0.5 mb-2">
              {d.eb3.featured_badge}
            </span>
            <h2 className="text-xl font-bold text-charcoal mb-1">{d.eb3.featured_title}</h2>
            <p className="text-sm text-muted-foreground">{d.eb3.featured_desc}</p>
          </div>
          <span className="inline-flex items-center gap-1 text-primary font-semibold text-sm shrink-0">
            {d.eb3.featured_cta}
            <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" />
          </span>
        </Link>

        {/* Forms */}
        <div className="mb-12">
          <h2 className="text-xl font-bold text-charcoal mb-6">{d.immigration_forms_title}</h2>
          <ul className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {d.immigration_forms.map((f) => (
              <li key={f.form} className="flex flex-col rounded-2xl border border-border bg-white p-5">
                <span className="w-fit rounded-full bg-teal-light px-2.5 py-0.5 text-xs font-semibold text-teal-dark">
                  Form {f.form}
                </span>
                <h3 className="mt-2 font-bold text-charcoal leading-snug">{f.title}</h3>
                <p className="mt-1 text-sm text-muted-foreground leading-relaxed">{f.desc}</p>
                <Link
                  href={`/${locale}/blog/${locale === "vi" ? f.blog_vi : f.blog_en}`}
                  className="mt-auto inline-flex w-fit items-center gap-1 pt-3 text-sm font-semibold text-primary hover:underline"
                >
                  {d.immigration_form_link.replace("{form}", f.form)}
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </Link>
              </li>
            ))}
          </ul>
          <p className="mt-4 text-sm text-muted-foreground">
            {d.immigration_fees_note}{" "}
            <Link href={tagPath(locale as Locale, "uscis-fees")} className="text-primary font-semibold hover:underline">
              {d.immigration_fees_link}
            </Link>
          </p>
        </div>

        {/* How it works */}
        <div className="mb-12">
          <h2 className="text-xl font-bold text-charcoal mb-6">{d.immigration_steps_title}</h2>
          <ol className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {d.immigration_steps.map((step, i) => (
              <li key={step.title} className="flex gap-3 rounded-xl border border-border bg-teal-light/50 p-4">
                <span aria-hidden="true" className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-primary text-sm font-bold text-white">
                  {i + 1}
                </span>
                <div>
                  <h3 className="font-semibold text-charcoal">{step.title}</h3>
                  <p className="mt-1 text-sm text-muted-foreground leading-relaxed">{step.desc}</p>
                </div>
              </li>
            ))}
          </ol>
        </div>

        {/* Single status certificate */}
        <Link
          href={`/${locale}/services/personal-documents/single-status-certificate`}
          className="group mb-12 flex items-center justify-between gap-4 rounded-2xl border border-border bg-white p-6 transition-colors hover:border-primary"
        >
          <div>
            <h2 className="text-lg font-bold text-charcoal mb-1">{d.immigration_single_title}</h2>
            <p className="text-sm text-muted-foreground">{d.immigration_single_desc}</p>
          </div>
          <ArrowRight className="h-5 w-5 shrink-0 text-primary transition-transform group-hover:translate-x-0.5" aria-hidden="true" />
        </Link>

        {/* What We Offer */}
        {immigrationOfferings.length > 0 && (
          <div className="mb-12">
            <h2 className="text-xl font-bold text-charcoal mb-6">{d.services_what_we_offer}</h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {immigrationOfferings.map((s, i) => (
                <div key={i} className="flex items-start gap-3 p-4 rounded-xl bg-teal-light/50 border border-border">
                  <CheckCircle className="h-5 w-5 text-primary mt-0.5 shrink-0" />
                  <span className="text-charcoal text-sm font-medium">{s.name}</span>
                </div>
              ))}
            </div>
          </div>
        )}

        <p className="mb-8 text-center text-muted-foreground">
          <Link href={`/${locale}/n400ready`} className="text-primary font-semibold hover:underline">
            N400 Ready
          </Link>
          {locale === "vi" ? ": luyện thi quốc tịch Mỹ miễn phí bằng tiếng Việt." : ": free U.S. citizenship test practice."}
        </p>

        {/* FAQ: <details> keeps the answers in the server HTML, matching the FAQPage data. */}
        <div className="mb-12">
          <h2 className="text-xl font-bold text-charcoal mb-6">{d.services_faq_title}</h2>
          <div className="divide-y divide-border border-y border-border">
            {d.immigration_faq.map((f) => (
              <details key={f.q} className="group">
                <summary className="flex cursor-pointer list-none justify-between gap-4 py-4 font-medium text-charcoal [&::-webkit-details-marker]:hidden">
                  {f.q}
                  <span aria-hidden="true" className="text-xl leading-none text-primary transition-transform duration-200 group-open:rotate-45">+</span>
                </summary>
                <p className="pb-4 text-sm text-muted-foreground leading-relaxed">{f.a}</p>
              </details>
            ))}
          </div>
        </div>

        {/* CTA */}
        <div className="text-center p-10 rounded-2xl border border-primary/20 bg-teal-light">
          <h3 className="text-2xl font-bold text-charcoal mb-2">
            {d.immigration_cta_title}
          </h3>
          <p className="text-muted-foreground text-sm mb-6">
            {d.immigration_cta_desc}
          </p>
          <Link href={`/${locale}/contact`}>
            <Button size="lg" className="bg-primary hover:bg-teal-dark text-white rounded-full px-8 gap-2">
              <Calendar className="h-4 w-4" />
              {d.immigration_cta}
            </Button>
          </Link>
        </div>
      </div>
    </div>
  );
}
