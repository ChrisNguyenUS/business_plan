import type { Locale } from "@/lib/i18n/config";
import { ORGANIZATION_ID } from "./json-ld";
import { SITE_URL } from "./site";

export const IMMIGRATION_PATH = "/services/immigration";

interface ImmigrationCopy {
  immigration_meta_title: string;
  immigration_meta_desc: string;
  immigration_faq: { q: string; a: string }[];
}

/** Service + FAQPage data for the immigration services page. */
export function immigrationJsonLd(d: ImmigrationCopy, locale: Locale) {
  return [
    {
      "@context": "https://schema.org",
      "@type": "Service",
      name: d.immigration_meta_title,
      description: d.immigration_meta_desc,
      serviceType: "Immigration form preparation",
      provider: { "@type": "Organization", "@id": ORGANIZATION_ID, name: "Manna One Solution", url: SITE_URL },
      areaServed: { "@type": "Country", name: "United States" },
      url: `${SITE_URL}/${locale}${IMMIGRATION_PATH}`,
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
}
