import type { MetadataRoute } from "next";
import type { Locale } from "@/lib/i18n/config";
import { listPublishedPosts } from "@/lib/blog/queries";
import { blogPostPath, localesWithTag, postSlugs } from "@/lib/blog/post-locale";
import { languageAlternates } from "@/lib/blog/post-seo";
import { tagPagePaths } from "@/lib/blog/tag-seo";
import { BLOG_TAGS } from "@/lib/blog/tags";
import type { BlogListRow } from "@/lib/blog/types";
import { SITE_URL } from "@/lib/seo/site";
import { SINGLE_STATUS_PATH } from "@/lib/seo/single-status-json-ld";
import { ALL_STATE_SLUGS } from "@/lib/n400/public/state-slugs";
import { listPublishedMonths } from "@/lib/visa-bulletin/public";
import { sitemapArchiveMonths } from "@/lib/visa-bulletin/seo";
import { getDolView } from "@/lib/dol-times/public";

// sitemap.ts sits outside [locale] and would otherwise be built once per deploy;
// regenerate hourly so posts published from the admin show up without a redeploy.
export const revalidate = 3600;

const locales = ["en", "vi"] as const;

// No lastModified on static pages: stamping the build time on every page tells
// crawlers that everything changed on each deploy, so they learn to ignore it.
function urls(path: string, priority: number, changeFrequency: MetadataRoute.Sitemap[number]["changeFrequency"]): MetadataRoute.Sitemap {
  return locales.map((locale) => ({
    url: `${SITE_URL}/${locale}${path}`,
    changeFrequency,
    priority,
    alternates: {
      languages: {
        en: `${SITE_URL}/en${path}`,
        vi: `${SITE_URL}/vi${path}`,
        "x-default": `${SITE_URL}/en${path}`,
      },
    },
  }));
}

function absoluteAlternates(paths: Partial<Record<Locale, string>>) {
  const absolute: Partial<Record<Locale, string>> = {};
  for (const [locale, path] of Object.entries(paths) as [Locale, string][]) absolute[locale] = `${SITE_URL}${path}`;
  return languageAlternates(absolute);
}

// A DB outage must not take the sitemap down: fall back to the static pages.
async function publishedPosts(): Promise<BlogListRow[]> {
  try {
    return await listPublishedPosts();
  } catch (error) {
    console.error(`sitemap: blog posts unavailable — ${error instanceof Error ? error.message : String(error)}`);
    return [];
  }
}

// Same rule as posts: a DB outage leaves the Visa Bulletin month pages out, not the sitemap.
async function bulletinMonths(): Promise<string[]> {
  try {
    return await listPublishedMonths();
  } catch (error) {
    console.error(`sitemap: visa bulletins unavailable — ${error instanceof Error ? error.message : String(error)}`);
    return [];
  }
}

// Same rule again: the DOL times page is listed only when it has published data (it 404s otherwise).
async function hasDolTimes(): Promise<boolean> {
  try {
    return (await getDolView()) !== null;
  } catch (error) {
    console.error(`sitemap: DOL times unavailable — ${error instanceof Error ? error.message : String(error)}`);
    return false;
  }
}

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const [posts, months, dolTimes] = await Promise.all([publishedPosts(), bulletinMonths(), hasDolTimes()]);

  // A locale's blog index is listed only when it has posts (empty ones are noindex).
  const withPosts = locales.filter((l) => posts.some((p) => postSlugs(p)[l]));
  const indexPaths: Partial<Record<Locale, string>> = {};
  for (const l of withPosts) indexPaths[l] = `/${l}/blog`;
  const blogIndex: MetadataRoute.Sitemap = withPosts.map((l) => ({
    url: `${SITE_URL}/${l}/blog`,
    changeFrequency: "weekly",
    priority: 0.7,
    alternates: { languages: absoluteAlternates(indexPaths) },
  }));

  const postEntries: MetadataRoute.Sitemap = posts.flatMap((post) => {
    const paths: Partial<Record<Locale, string>> = {};
    for (const [l, slug] of Object.entries(postSlugs(post)) as [Locale, string][]) paths[l] = blogPostPath(l, slug);
    return Object.values(paths).map((path) => ({
      url: `${SITE_URL}${path}`,
      lastModified: new Date(post.updated_at),
      alternates: { languages: absoluteAlternates(paths) },
    }));
  });

  // One entry per hashtag page that has posts in that locale (empty ones 404).
  const tagEntries: MetadataRoute.Sitemap = BLOG_TAGS.flatMap((tag) => {
    const tagged = posts.filter((p) => (p.tags ?? []).includes(tag.key));
    const paths = tagPagePaths(tag, localesWithTag(posts, tag.key));
    const newest = Math.max(...tagged.map((p) => new Date(p.updated_at).getTime()));
    return Object.values(paths).map((path) => ({
      url: `${SITE_URL}${path}`,
      lastModified: new Date(newest),
      changeFrequency: "weekly" as const,
      priority: 0.6,
      alternates: { languages: absoluteAlternates(paths) },
    }));
  });

  return [
    ...urls("", 1.0, "weekly"),
    ...urls("/services", 0.9, "monthly"),
    ...urls("/services/immigration", 0.9, "monthly"),
    ...urls("/services/immigration/eb3", 0.8, "monthly"),
    ...urls("/services/personal-documents", 0.9, "monthly"),
    ...urls(SINGLE_STATUS_PATH, 0.8, "monthly"),
    ...urls("/services/tax", 0.9, "monthly"),
    ...urls("/services/business", 0.9, "monthly"),
    ...urls("/services/ai", 0.9, "monthly"),
    ...urls("/services/insurance", 0.9, "monthly"),
    ...urls("/n400ready", 0.9, "monthly"),
    ...ALL_STATE_SLUGS.flatMap((slug) => urls(`/n400ready/states/${slug}`, 0.6, "monthly")),
    ...urls("/visa-bulletin", 0.9, "weekly"),
    ...sitemapArchiveMonths(months).flatMap((m) => urls(`/visa-bulletin/${m.slice(0, 7)}`, 0.4, "yearly")),
    ...(dolTimes ? urls("/dol-processing-times", 0.8, "monthly") : []),
    ...urls("/about", 0.8, "monthly"),
    ...urls("/contact", 0.8, "weekly"),
    ...blogIndex,
    ...postEntries,
    ...tagEntries,
    // Legal pages are English-only for now: /vi canonicalizes to /en, so only /en is listed.
    { url: `${SITE_URL}/en/privacy-policy`, changeFrequency: "yearly", priority: 0.3 },
    { url: `${SITE_URL}/en/terms-of-service`, changeFrequency: "yearly", priority: 0.3 },
  ];
}
