import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import en from "./en.json";
import vi from "./vi.json";

function strings(value: unknown): string[] {
  if (typeof value === "string") return [value];
  return Object.values(value as object).flatMap(strings);
}

/** Every key path, with array positions, so the two locales can be compared. */
function keys(value: unknown, prefix = ""): string[] {
  if (typeof value === "string") return [prefix];
  return Object.entries(value as object).flatMap(([k, v]) => keys(v, `${prefix}.${k}`));
}

describe("single status page copy", () => {
  it("has the same keys in both locales", () => {
    expect(keys(vi.single_status)).toEqual(keys(en.single_status));
  });

  for (const [locale, d] of [["en", en], ["vi", vi]] as const) {
    const copy = d.single_status;

    it(`${locale} has no empty string`, () => {
      for (const value of strings(copy)) expect(value.trim()).not.toBe("");
    });

    it(`${locale} carries no price and no expert claim`, () => {
      expect(JSON.stringify(copy)).not.toMatch(/\$|chuyên gia|expert/i);
    });

    it(`${locale} mentions consular legalization only to say it is no longer needed`, () => {
      for (const value of strings(copy)) {
        if (/hợp pháp hóa|legali[sz]ation/i.test(value)) expect(value).toMatch(/không (còn|cần)|no consular|no longer/i);
      }
    });

    it(`${locale} has 5 FAQ entries`, () => {
      expect(copy.faq).toHaveLength(5);
    });

    it(`${locale} links to blog posts that exist`, () => {
      for (const slug of [copy.guide_slug, copy.spouse_slug]) {
        const draft = fileURLToPath(new URL(`../../../../docs/content/blog/${locale}/${slug}.md`, import.meta.url));
        expect(existsSync(draft), slug).toBe(true);
      }
    });

    it(`${locale} description fits search results`, () => {
      expect(copy.meta_desc.length).toBeGreaterThanOrEqual(120);
      expect(copy.meta_desc.length).toBeLessThanOrEqual(160);
    });
  }
});
