import Link from "next/link";
import { ArrowRight, Calendar, CheckCircle, Info, XCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { Locale } from "@/lib/i18n/config";
import { getDictionary } from "@/lib/i18n/get-dictionary";
import { localeAlternates } from "@/lib/seo/alternates";
import { serializeJsonLd } from "@/lib/seo/json-ld";
import { SINGLE_STATUS_PATH as PATH, singleStatusJsonLd } from "@/lib/seo/single-status-json-ld";

const OG_IMAGE = "/images/blog/cong-ham-doc-than.webp";

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  const { single_status: copy } = await getDictionary(locale as Locale);
  return {
    title: copy.meta_title,
    description: copy.meta_desc,
    alternates: localeAlternates(locale as Locale, PATH),
    // A page-level openGraph replaces the layout's, so repeat type and siteName.
    openGraph: {
      type: "website",
      siteName: "Manna One Solution",
      url: `/${locale}${PATH}`,
      title: copy.meta_title,
      description: copy.meta_desc,
      images: [OG_IMAGE],
    },
    twitter: { card: "summary_large_image", images: [OG_IMAGE] },
  };
}

export default async function SingleStatusPage({ params }: { params: Promise<{ locale: string }> }) {
  const locale = (await params).locale as Locale;
  const d = await getDictionary(locale);
  const copy = d.single_status;

  return (
    <div className="py-16 lg:py-24">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: serializeJsonLd(singleStatusJsonLd(copy, locale)) }} />
      <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="mb-12">
          <h1 className="text-3xl lg:text-5xl font-bold text-charcoal mb-4">{copy.h1}</h1>
          <p className="text-muted-foreground text-lg leading-relaxed max-w-2xl">{copy.intro}</p>
          <div className="mt-6 flex max-w-2xl gap-3 rounded-2xl border border-primary bg-teal-light/60 p-5">
            <Info aria-hidden="true" className="mt-0.5 h-5 w-5 shrink-0 text-primary" />
            <div>
              <p className="font-bold text-charcoal">{copy.callout_title}</p>
              <p className="mt-1 text-sm text-muted-foreground leading-relaxed">{copy.callout_text}</p>
            </div>
          </div>
        </div>

        <section className="mb-12">
          <h2 className="text-xl font-bold text-charcoal mb-6">{copy.docs_title}</h2>
          <div className="grid gap-4">
            {copy.doc_groups.map((group) => (
              <div key={group.title} className="rounded-2xl border border-border bg-white p-5">
                <h3 className="font-bold text-charcoal">{group.title}</h3>
                <ul className="mt-3 grid gap-2">
                  {group.items.map((item) => (
                    <li key={item} className="flex gap-3 text-sm text-charcoal leading-relaxed">
                      <CheckCircle aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
                      {item}
                    </li>
                  ))}
                </ul>
                {group.note && <p className="mt-3 text-sm text-muted-foreground leading-relaxed">{group.note}</p>}
              </div>
            ))}
          </div>
          <p className="mt-4 text-sm text-muted-foreground leading-relaxed">{copy.docs_note}</p>
        </section>

        <div className="mb-12 grid gap-4 md:grid-cols-2">
          <section className="rounded-2xl border border-border bg-teal-light/50 p-5">
            <h2 className="text-xl font-bold text-charcoal">{copy.helps_title}</h2>
            <p className="mt-2 text-sm text-muted-foreground">{copy.helps_intro}</p>
            <ul className="mt-4 grid gap-2">
              {copy.helps.map((item) => (
                <li key={item} className="flex gap-3 text-sm text-charcoal leading-relaxed">
                  <CheckCircle aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
                  {item}
                </li>
              ))}
            </ul>
          </section>
          <section className="rounded-2xl border border-border bg-muted/40 p-5">
            <h2 className="text-xl font-bold text-charcoal">{copy.not_title}</h2>
            <ul className="mt-4 grid gap-2">
              {copy.not_items.map((item) => (
                <li key={item} className="flex gap-3 text-sm text-charcoal leading-relaxed">
                  <XCircle aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" />
                  {item}
                </li>
              ))}
            </ul>
          </section>
        </div>

        <section className="mb-12">
          <h2 className="text-xl font-bold text-charcoal mb-6">{copy.steps_title}</h2>
          <ol className="grid gap-4">
            {copy.steps.map((step, i) => (
              <li key={step.title} className="flex gap-3 rounded-xl border border-border bg-white p-4">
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
        </section>

        <section className="mb-12">
          <h2 className="text-xl font-bold text-charcoal mb-3">{copy.time_title}</h2>
          <p className="text-muted-foreground leading-relaxed">{copy.time_text}</p>
        </section>

        {/* FAQ: <details> keeps the answers in the server HTML, matching the FAQPage data. */}
        <section className="mb-12">
          <h2 className="text-xl font-bold text-charcoal mb-6">{d.services_faq_title}</h2>
          <div className="divide-y divide-border border-y border-border">
            {copy.faq.map((f) => (
              <details key={f.q} className="group">
                <summary className="flex cursor-pointer list-none justify-between gap-4 py-4 font-medium text-charcoal [&::-webkit-details-marker]:hidden">
                  {f.q}
                  <span aria-hidden="true" className="text-xl leading-none text-primary transition-transform duration-200 group-open:rotate-45">+</span>
                </summary>
                <p className="pb-4 text-sm text-muted-foreground leading-relaxed">{f.a}</p>
              </details>
            ))}
          </div>
        </section>

        <section className="mb-12">
          <h2 className="text-xl font-bold text-charcoal mb-4">{copy.links_title}</h2>
          <ul className="grid gap-3">
            {[
              { slug: copy.guide_slug, label: copy.guide_link },
              { slug: copy.spouse_slug, label: copy.spouse_link },
            ].map((link) => (
              <li key={link.slug}>
                <Link href={`/${locale}/blog/${link.slug}`} className="inline-flex items-center gap-1 font-semibold text-primary hover:underline">
                  {link.label}
                  <ArrowRight className="h-4 w-4 shrink-0" aria-hidden="true" />
                </Link>
              </li>
            ))}
          </ul>
        </section>

        <div className="text-center p-10 rounded-2xl border border-primary/20 bg-teal-light">
          <h2 className="text-2xl font-bold text-charcoal mb-2">{copy.cta_title}</h2>
          <p className="text-muted-foreground text-sm mb-6">{copy.cta_desc}</p>
          <Link href={`/${locale}/contact`}>
            <Button size="lg" className="bg-primary hover:bg-teal-dark text-white rounded-full px-8 gap-2">
              <Calendar className="h-4 w-4" />
              {copy.cta}
            </Button>
          </Link>
        </div>
      </div>
    </div>
  );
}
