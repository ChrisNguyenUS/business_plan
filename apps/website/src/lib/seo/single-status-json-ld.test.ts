import { describe, expect, it } from "vitest";
import en from "@/messages/en.json";
import vi from "@/messages/vi.json";
import { ORGANIZATION_ID } from "./json-ld";
import { singleStatusJsonLd } from "./single-status-json-ld";

describe("singleStatusJsonLd", () => {
  for (const [locale, d] of [["en", en], ["vi", vi]] as const) {
    it(`${locale}: describes the service and lists the page's FAQ`, () => {
      const [service, faq] = singleStatusJsonLd(d.single_status, locale);
      expect([service["@type"], faq["@type"]]).toEqual(["Service", "FAQPage"]);
      expect(service.provider?.["@id"]).toBe(ORGANIZATION_ID);
      expect(service.url).toBe(`https://www.mannaos.com/${locale}/services/personal-documents/single-status-certificate`);
      expect(faq.mainEntity?.map((q) => q.name)).toEqual(d.single_status.faq.map((f) => f.q));
    });
  }
});
