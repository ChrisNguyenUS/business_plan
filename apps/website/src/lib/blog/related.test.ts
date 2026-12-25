import { describe, expect, it } from "vitest";
import { featuredPosts, relatedPosts } from "./related";
import { toListRow } from "./post-locale";
import type { LocalizedListPost, LocalizedPost } from "./types";

function post(id: string, over: Partial<LocalizedPost> = {}): LocalizedPost & LocalizedListPost {
  return {
    id, locale: "vi", slug: id, title: id, excerpt: "", content: "", faq: [], readingMinutes: 1,
    authorName: "Manna One Solution", coverImageUrl: null, category: "immigration", tags: [],
    publishedAt: "2026-10-01T00:00:00Z", updatedAt: "2026-10-01T00:00:00Z", slugs: { vi: id },
    ...over,
  };
}

describe("relatedPosts", () => {
  it("ranks shared hashtags above a shared category, and never returns the post itself", () => {
    const current = post("a", { tags: ["sponsor-spouse", "family-petitions"] });
    const sameCategory = post("b");
    const oneTag = post("c", { tags: ["family-petitions"] });
    const twoTags = post("d", { tags: ["sponsor-spouse", "family-petitions"] });
    expect(relatedPosts(current, [current, sameCategory, oneTag, twoTags]).map((p) => p.id)).toEqual(["d", "c", "b"]);
  });

  it("leaves out unrelated posts and posts the body already links to", () => {
    const current = post("a", { tags: ["eb3"], content: "Xem [EB-3 là gì](/vi/blog/linked)." });
    const linked = post("linked", { tags: ["eb3"] });
    const otherCategory = post("tax-post", { category: "tax" });
    const fresh = post("fresh", { tags: ["eb3"] });
    expect(relatedPosts(current, [linked, otherCategory, fresh]).map((p) => p.id)).toEqual(["fresh"]);
  });

  it("breaks ties with the newest post and stops at the limit", () => {
    const current = post("a");
    const older = post("older", { publishedAt: "2026-09-01T00:00:00Z" });
    const newer = post("newer", { publishedAt: "2026-11-01T00:00:00Z" });
    const newest = post("newest", { publishedAt: "2026-12-01T00:00:00Z" });
    expect(relatedPosts(current, [older, newer, newest], 2).map((p) => p.id)).toEqual(["newest", "newer"]);
  });
});

describe("featuredPosts", () => {
  it("keeps the configured order, uses the page language and skips missing posts", () => {
    const row = (slug_vi: string, slug_en: string | null) => ({
      id: slug_vi, slug_vi, slug_en, title_vi: slug_vi, title_en: slug_en, excerpt_vi: "e", excerpt_en: slug_en ? "e" : null,
      content_vi: "c", content_en: slug_en ? "c" : null, faq_vi: [], faq_en: [], author_name: "M", cover_image_url: null,
      category: "immigration", tags: [], post_type: "article", published: true,
      published_at: "2026-10-01T00:00:00Z", created_at: "2026-10-01T00:00:00Z", updated_at: "2026-10-01T00:00:00Z",
    });
    const rows = [row("b", "b-en"), row("a", "a-en"), row("vi-only", null)].map(toListRow);
    expect(featuredPosts(rows, "en", ["a", "missing", "b", "vi-only"]).map((p) => p.slug)).toEqual(["a-en", "b-en"]);
    expect(featuredPosts(rows, "vi", ["vi-only", "a"]).map((p) => p.slug)).toEqual(["vi-only", "a"]);
  });
});
