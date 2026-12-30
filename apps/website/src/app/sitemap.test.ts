import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { toListRow } from "@/lib/blog/post-locale";
import type { BlogListRow } from "@/lib/blog/types";

const listPublishedPosts = vi.fn<() => Promise<BlogListRow[]>>();
vi.mock("@/lib/blog/queries", () => ({ listPublishedPosts: () => listPublishedPosts() }));
const getDolView = vi.fn<() => Promise<unknown>>();
vi.mock("@/lib/dol-times/public", () => ({ getDolView: () => getDolView() }));

import sitemap from "./sitemap";

const viPost = toListRow({
  id: "p1", slug_en: null, slug_vi: "don-n-400-la-gi",
  title_en: null, title_vi: "Đơn N-400 là gì?", excerpt_en: null, excerpt_vi: "x",
  content_en: null, content_vi: "Nội dung", faq_en: [], faq_vi: [],
  author_name: "Manna One Solution", cover_image_url: null, category: "immigration", tags: [], post_type: "article",
  published: true, published_at: "2026-10-20T15:00:00Z", created_at: "2026-10-19T15:00:00Z", updated_at: "2026-10-21T15:00:00Z",
});

// Braces matter: a function returned from beforeEach is run as teardown.
beforeEach(() => {
  listPublishedPosts.mockResolvedValue([]);
  getDolView.mockResolvedValue(null);
});
afterEach(() => vi.useRealTimers());

describe("sitemap.xml", () => {
  it("lists the English-only legal pages once, under /en", async () => {
    const urls = (await sitemap()).map((e) => e.url);
    expect(urls).toContain("https://www.mannaos.com/en/privacy-policy");
    expect(urls).toContain("https://www.mannaos.com/en/terms-of-service");
    expect(urls).not.toContain("https://www.mannaos.com/vi/privacy-policy");
    expect(urls).not.toContain("https://www.mannaos.com/vi/terms-of-service");
  });

  it("lists only www URLs, never the apex host that redirects", async () => {
    listPublishedPosts.mockResolvedValue([viPost]);
    for (const entry of await sitemap()) {
      expect(entry.url.startsWith("https://www.mannaos.com/")).toBe(true);
    }
  });

  it("gives each page its en, vi and x-default (English) alternates", async () => {
    const about = (await sitemap()).find((e) => e.url === "https://www.mannaos.com/vi/about");
    expect(about?.alternates?.languages).toEqual({
      en: "https://www.mannaos.com/en/about",
      vi: "https://www.mannaos.com/vi/about",
      "x-default": "https://www.mannaos.com/en/about",
    });
  });

  it("lists the single status paperwork page in both languages", async () => {
    const path = "/services/personal-documents/single-status-certificate";
    const entries = await sitemap();
    for (const locale of ["en", "vi"]) {
      const entry = entries.find((e) => e.url === `https://www.mannaos.com/${locale}${path}`);
      expect(entry?.alternates?.languages).toEqual({
        en: `https://www.mannaos.com/en${path}`,
        vi: `https://www.mannaos.com/vi${path}`,
        "x-default": `https://www.mannaos.com/en${path}`,
      });
    }
  });

  it("does not stamp the build time as every page's last modification", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-01-01T00:00:00Z"));
    const january = await sitemap();
    vi.setSystemTime(new Date("2026-06-01T00:00:00Z"));
    expect(await sitemap()).toEqual(january);
  });

  it("adds each published post in the locales it exists in, with its real update date", async () => {
    listPublishedPosts.mockResolvedValue([viPost]);
    const entries = await sitemap();
    expect(entries.find((e) => e.url.endsWith("/blog/don-n-400-la-gi"))).toEqual({
      url: "https://www.mannaos.com/vi/blog/don-n-400-la-gi",
      lastModified: new Date("2026-10-21T15:00:00Z"),
      alternates: {
        languages: {
          vi: "https://www.mannaos.com/vi/blog/don-n-400-la-gi",
          "x-default": "https://www.mannaos.com/vi/blog/don-n-400-la-gi",
        },
      },
    });
    expect(entries.some((e) => e.url === "https://www.mannaos.com/vi/blog")).toBe(true);
    expect(entries.some((e) => e.url === "https://www.mannaos.com/en/blog")).toBe(false);
  });

  it("is regenerated periodically so newly published posts appear without a deploy", async () => {
    const mod = await import("./sitemap");
    expect(mod.revalidate).toBeGreaterThan(0);
    expect(mod.revalidate).toBeLessThanOrEqual(3600);
  });

  it("lists the N400 Ready landing page in both languages", async () => {
    const landing = (await sitemap()).find((e) => e.url === "https://www.mannaos.com/vi/n400ready");
    expect(landing?.alternates?.languages).toEqual({
      en: "https://www.mannaos.com/en/n400ready",
      vi: "https://www.mannaos.com/vi/n400ready",
      "x-default": "https://www.mannaos.com/en/n400ready",
    });
    expect(landing?.lastModified).toBeUndefined();
  });

  it("lists all 56 N400 Ready state pages in both languages", async () => {
    const entries = await sitemap();
    const states = entries.filter((e) => e.url.includes("/n400ready/states/"));
    expect(states).toHaveLength(112);
    expect(states.find((e) => e.url === "https://www.mannaos.com/vi/n400ready/states/texas")?.alternates?.languages).toEqual({
      en: "https://www.mannaos.com/en/n400ready/states/texas",
      vi: "https://www.mannaos.com/vi/n400ready/states/texas",
      "x-default": "https://www.mannaos.com/en/n400ready/states/texas",
    });
  });

  it("still returns the site's pages when the blog query fails", async () => {
    listPublishedPosts.mockImplementation(async () => {
      throw new Error("db down");
    });
    const entries = await sitemap();
    expect(entries.some((e) => e.url === "https://www.mannaos.com/vi/about")).toBe(true);
  });

  it("lists a hashtag page per locale that has posts, dated by its newest post", async () => {
    const tagged = { ...viPost, id: "p2", slug_vi: "bao-lanh-cha-me-sang-my", tags: ["sponsor-parents", "nope"], updated_at: "2026-10-25T10:00:00Z" };
    listPublishedPosts.mockResolvedValue([viPost, tagged]);
    const entries = await sitemap();
    const tagEntry = entries.find((e) => e.url === "https://www.mannaos.com/vi/blog/chu-de/bao-lanh-cha-me");
    expect(tagEntry?.lastModified).toEqual(new Date("2026-10-25T10:00:00Z"));
    expect(tagEntry?.alternates?.languages).toEqual({
      vi: "https://www.mannaos.com/vi/blog/chu-de/bao-lanh-cha-me",
      "x-default": "https://www.mannaos.com/vi/blog/chu-de/bao-lanh-cha-me",
    });
    expect(entries.some((e) => e.url.includes("/en/blog/topics/"))).toBe(false);
    expect(entries.some((e) => e.url.includes("/blog/chu-de/the-xanh"))).toBe(false);
  });

  it("lists /vi and /en dol-processing-times when DOL data is published", async () => {
    getDolView.mockResolvedValue({ latest: {}, history: [], previous: null });
    const urls = (await sitemap()).map((e) => e.url);
    expect(urls).toContain("https://www.mannaos.com/vi/dol-processing-times");
    expect(urls).toContain("https://www.mannaos.com/en/dol-processing-times");
  });

  it("leaves dol-processing-times out when there is no data or the read fails", async () => {
    getDolView.mockResolvedValue(null);
    expect((await sitemap()).some((e) => e.url.includes("dol-processing-times"))).toBe(false);
    getDolView.mockRejectedValue(new Error("db down"));
    expect((await sitemap()).some((e) => e.url.includes("dol-processing-times"))).toBe(false);
  });
});
