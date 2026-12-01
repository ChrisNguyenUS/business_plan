import { describe, expect, it } from "vitest";
import en from "./en.json";
import vi from "./vi.json";

// Search results cut titles past ~60 characters and descriptions past ~160.
describe("page SEO copy", () => {
  for (const [locale, d] of [["en", en], ["vi", vi]] as const) {
    for (const page of ["about", "services"] as const) {
      it(`${locale} ${page} title and description fit search results`, () => {
        const title = d[`${page}_meta_title`];
        const description = d[`${page}_meta_description`];
        expect(title.length).toBeGreaterThan(20);
        expect(title.length).toBeLessThanOrEqual(60);
        expect(description.length).toBeGreaterThanOrEqual(120);
        expect(description.length).toBeLessThanOrEqual(160);
      });
    }
  }
});
