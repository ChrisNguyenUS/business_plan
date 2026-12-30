import { describe, expect, it } from "vitest";
import en from "@/messages/en.json";
import vi from "@/messages/vi.json";
import { immigrationJsonLd } from "./immigration-json-ld";
import { ORGANIZATION_ID } from "./json-ld";

describe("immigrationJsonLd", () => {
  for (const [locale, d] of [["en", en], ["vi", vi]] as const) {
    it(`${locale}: describes the service and lists the page's FAQ`, () => {
      const [service, faq] = immigrationJsonLd(d, locale);
      expect([service["@type"], faq["@type"]]).toEqual(["Service", "FAQPage"]);
      expect(service.provider?.["@id"]).toBe(ORGANIZATION_ID);
      expect(faq.mainEntity?.map((q) => q.name)).toEqual(d.immigration_faq.map((f) => f.q));
    });
  }
});
