import { locales, type Locale } from "@/lib/i18n/config";
import { readingMinutes } from "./reading-time";
import type { BlogListRow, BlogPostRow, FaqItem, LocalizedListPost, LocalizedPost } from "./types";

const filled = (s: string | null) => !!s && s.trim() !== "";

function fieldsFor(post: BlogPostRow | BlogListRow, locale: Locale) {
  return locale === "vi"
    ? { slug: post.slug_vi, title: post.title_vi, excerpt: post.excerpt_vi }
    : { slug: post.slug_en, title: post.title_en, excerpt: post.excerpt_en };
}

function hasBody(post: BlogPostRow | BlogListRow, locale: Locale): boolean {
  if ("minutes_vi" in post) return post[`minutes_${locale}`] !== null;
  return filled(post[`content_${locale}`]);
}

/** A row for the shared list: the bodies are replaced by their reading time. */
export function toListRow(post: BlogPostRow): BlogListRow {
  const minutes = (body: string | null) => (filled(body) ? readingMinutes(body!) : null);
  return {
    id: post.id,
    slug_en: post.slug_en,
    slug_vi: post.slug_vi,
    title_en: post.title_en,
    title_vi: post.title_vi,
    excerpt_en: post.excerpt_en,
    excerpt_vi: post.excerpt_vi,
    minutes_en: minutes(post.content_en),
    minutes_vi: minutes(post.content_vi),
    author_name: post.author_name,
    cover_image_url: post.cover_image_url,
    category: post.category,
    tags: post.tags,
    post_type: post.post_type,
    published: post.published,
    published_at: post.published_at,
    created_at: post.created_at,
    updated_at: post.updated_at,
  };
}

export function blogPostPath(locale: Locale, slug: string): string {
  return `/${locale}/blog/${slug}`;
}

/**
 * Locales whose slug, title, excerpt and content are all filled in — the post
 * "exists" there. Same rule as the publish guard: the excerpt is the page's
 * meta description, so a language without one is not live.
 */
export function postSlugs(post: BlogPostRow | BlogListRow): Partial<Record<Locale, string>> {
  const slugs: Partial<Record<Locale, string>> = {};
  for (const locale of locales) {
    const f = fieldsFor(post, locale);
    if (filled(f.slug) && filled(f.title) && filled(f.excerpt) && hasBody(post, locale)) slugs[locale] = f.slug!;
  }
  return slugs;
}

/** Where the admin's "Xem bài" link goes: the live Vietnamese page, else the live English one. */
export function viewPostPath(post: BlogPostRow): string | null {
  const slugs = postSlugs(post);
  if (slugs.vi) return blogPostPath("vi", slugs.vi);
  if (slugs.en) return blogPostPath("en", slugs.en);
  return null;
}

function localizeBase(post: BlogPostRow | BlogListRow, locale: Locale) {
  const slugs = postSlugs(post);
  const slug = slugs[locale];
  if (!slug) return null;
  const f = fieldsFor(post, locale);
  return {
    id: post.id,
    locale,
    slug,
    title: f.title!,
    excerpt: f.excerpt ?? "",
    authorName: post.author_name,
    coverImageUrl: post.cover_image_url,
    category: post.category,
    tags: post.tags ?? [],
    publishedAt: post.published_at ?? post.created_at,
    updatedAt: post.updated_at,
    slugs,
  };
}

export function localizePost(post: BlogPostRow, locale: Locale): LocalizedPost | null {
  const base = localizeBase(post, locale);
  if (!base) return null;
  return { ...base, content: post[`content_${locale}`]!, faq: (post[`faq_${locale}`] ?? []) as FaqItem[] };
}

export function localizeListPost(post: BlogListRow, locale: Locale): LocalizedListPost | null {
  const base = localizeBase(post, locale);
  return base && { ...base, readingMinutes: post[`minutes_${locale}`]! };
}

/**
 * Posts for a blog index page. When the page's language has none, show the
 * other language's posts (linked in their own language) instead of an empty page.
 */
export function blogIndexPosts(rows: BlogListRow[], locale: Locale): { fallback: boolean; posts: LocalizedListPost[] } {
  const own = rows.flatMap((r) => localizeListPost(r, locale) ?? []);
  if (own.length > 0) return { fallback: false, posts: own };
  const others = locales
    .filter((l) => l !== locale)
    .flatMap((l) => rows.flatMap((r) => localizeListPost(r, l) ?? []));
  return { fallback: others.length > 0, posts: others };
}

export type PostRoute =
  | { kind: "render"; post: LocalizedPost }
  | { kind: "redirect"; to: string }
  | { kind: "not-found" };

/** `candidates` = published rows whose slug_en or slug_vi equals `slug`. */
export function resolvePostRoute(candidates: BlogPostRow[], locale: Locale, slug: string): PostRoute {
  const own = candidates.find((p) => postSlugs(p)[locale] === slug);
  if (own) return { kind: "render", post: localizePost(own, locale)! };
  for (const p of candidates) {
    const target = postSlugs(p)[locale];
    if (target) return { kind: "redirect", to: blogPostPath(locale, target) };
  }
  return { kind: "not-found" };
}

/** For each locale, a post's slug there mapped to its slug in the other language (posts that exist in both). */
export type PostSlugAlternates = Record<Locale, Record<string, string>>;

export function postSlugAlternates(
  rows: Pick<BlogPostRow, "slug_vi" | "slug_en" | "title_vi" | "title_en" | "excerpt_vi" | "excerpt_en">[],
): PostSlugAlternates {
  const out: PostSlugAlternates = { vi: {}, en: {} };
  for (const r of rows) {
    const live = (slug: string | null, title: string | null, excerpt: string | null) =>
      filled(slug) && filled(title) && filled(excerpt);
    if (live(r.slug_vi, r.title_vi, r.excerpt_vi) && live(r.slug_en, r.title_en, r.excerpt_en)) {
      out.vi[r.slug_vi!] = r.slug_en!;
      out.en[r.slug_en!] = r.slug_vi!;
    }
  }
  return out;
}

/** A hashtag's posts as one locale's pages see them, in the rows' order. */
export function postsForTag(rows: BlogListRow[], key: string, locale: Locale): LocalizedListPost[] {
  return rows.filter((r) => (r.tags ?? []).includes(key)).flatMap((r) => localizeListPost(r, locale) ?? []);
}

/** Locales in which a hashtag page has at least one post. */
export function localesWithTag(rows: BlogListRow[], key: string): Locale[] {
  return locales.filter((l) => postsForTag(rows, key, l).length > 0);
}
