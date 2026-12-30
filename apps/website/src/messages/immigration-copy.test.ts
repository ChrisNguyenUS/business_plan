import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import en from "./en.json";
import vi from "./vi.json";

const FORMS = ["N-400", "I-130", "I-485", "I-90", "I-751", "I-765", "I-131", "I-864"];

function blogDraft(locale: string, slug: string) {
  return fileURLToPath(new URL(`../../../../docs/content/blog/${locale}/${slug}.md`, import.meta.url));
}

describe("immigration services page copy", () => {
  for (const [locale, d] of [["en", en], ["vi", vi]] as const) {
    it(`${locale} has a card for each of the 8 forms, with no empty field`, () => {
      expect(d.immigration_forms.map((f) => f.form)).toEqual(FORMS);
      for (const card of d.immigration_forms) {
        for (const value of Object.values(card)) expect(value.trim()).not.toBe("");
      }
    });

    it(`${locale} form cards carry no price and no expert claim`, () => {
      expect(JSON.stringify(d.immigration_forms)).not.toMatch(/\$|chuyên gia|expert/i);
    });

    it(`${locale} form cards link to blog posts that exist`, () => {
      for (const card of d.immigration_forms) {
        expect(existsSync(blogDraft("vi", card.blog_vi)), card.blog_vi).toBe(true);
        expect(existsSync(blogDraft("en", card.blog_en)), card.blog_en).toBe(true);
      }
    });

    it(`${locale} description fits search results`, () => {
      expect(d.immigration_meta_desc.length).toBeGreaterThanOrEqual(120);
      expect(d.immigration_meta_desc.length).toBeLessThanOrEqual(160);
    });
  }
});
