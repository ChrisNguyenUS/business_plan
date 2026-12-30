import type { Locale } from "@/lib/i18n/config";
import { ORGANIZATION_ID } from "./json-ld";
import { SITE_URL } from "./site";

export const SINGLE_STATUS_PATH = "/services/personal-documents/single-status-certificate";

interface SingleStatusCopy {
  meta_title: string;
  meta_desc: string;
  faq: { q: string; a: string }[];
}

/** Service + FAQPage data for the single status paperwork page. */
export function singleStatusJsonLd(copy: SingleStatusCopy, locale: Locale) {
  return [
    {
      "@context": "https://schema.org",
      "@type": "Service",
      name: copy.meta_title,
      description: copy.meta_desc,
      serviceType: "Single status paperwork preparation for marriage in Vietnam",
      provider: { "@type": "Organization", "@id": ORGANIZATION_ID, name: "Manna One Solution", url: SITE_URL },
      areaServed: { "@type": "Country", name: "United States" },
      url: `${SITE_URL}/${locale}${SINGLE_STATUS_PATH}`,
    },
    {
      "@context": "https://schema.org",
      "@type": "FAQPage",
      mainEntity: copy.faq.map((f) => ({
        "@type": "Question",
        name: f.q,
        acceptedAnswer: { "@type": "Answer", text: f.a },
      })),
    },
  ];
}
