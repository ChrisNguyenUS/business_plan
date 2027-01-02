import { describe, expect, it } from "vitest";
import { postCta } from "./post-cta";

describe("postCta", () => {
  it("gives EB-3 posts the EB-3 call to action", () => {
    expect(postCta({ category: "immigration", tags: ["eb3", "green-card"], slugs: {} })).toBe("eb3");
  });

  it("gives other immigration posts the N400 Ready call to action", () => {
    expect(postCta({ category: "immigration", tags: ["green-card"], slugs: {} })).toBe("n400");
  });

  it("sends single status posts to the single status service, whatever their category", () => {
    expect(postCta({ category: "immigration", tags: ["sponsor-spouse"], slugs: { vi: "cong-ham-doc-than" } })).toBe("single-status");
    expect(postCta({ category: "documents", tags: [], slugs: { vi: "giay-xac-nhan-khong-co-ho-so-ket-hon" } })).toBe("single-status");
  });

  it("matches single status posts on the English page too", () => {
    expect(postCta({ category: "immigration", tags: [], slugs: { vi: "cong-ham-doc-than", en: "single-status-certificate-marry-in-vietnam" } })).toBe("single-status");
  });

  it("gives other document posts the personal documents call to action", () => {
    expect(postCta({ category: "documents", tags: ["passport"], slugs: { vi: "lam-passport-my-lan-dau" } })).toBe("documents");
  });

  it("shows no call to action on other topics", () => {
    expect(postCta({ category: "tax", tags: [], slugs: {} })).toBeNull();
  });
});
