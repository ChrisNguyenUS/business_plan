import type { Locale } from "@/lib/i18n/config";

export type FaqItem = { q: string; a: string };

/** One row of public.blog_posts (migration website_01). */
export interface BlogPostRow {
  id: string;
  slug_en: string | null;
  slug_vi: string | null;
  title_en: string | null;
  title_vi: string | null;
  excerpt_en: string | null;
  excerpt_vi: string | null;
  content_en: string | null;
  content_vi: string | null;
  faq_en: FaqItem[];
  faq_vi: FaqItem[];
  author_name: string;
  cover_image_url: string | null;
  category: string;
  /** Hashtag keys from src/lib/blog/tags.ts (migration website_02). */
  tags: string[];
  /** Slugs the post gave up after going public; old links redirect (migration website_03). */
  previous_slugs?: string[];
  post_type: string;
  published: boolean;
  published_at: string | null;
  created_at: string;
  updated_at: string;
}

/**
 * One post in the shared, cached list: everything pages need to link to it, without
 * the bodies. `minutes_*` is the body's reading time, null when that body is blank.
 */
export type BlogListRow = Omit<BlogPostRow, "content_en" | "content_vi" | "faq_en" | "faq_vi" | "previous_slugs"> & {
  minutes_en: number | null;
  minutes_vi: number | null;
};

/** A post as one locale's page sees it. `slugs` lists every locale the post exists in. */
export interface LocalizedPost {
  id: string;
  locale: Locale;
  slug: string;
  title: string;
  excerpt: string;
  content: string;
  faq: FaqItem[];
  authorName: string;
  coverImageUrl: string | null;
  category: string;
  tags: string[];
  publishedAt: string;
  updatedAt: string;
  slugs: Partial<Record<Locale, string>>;
}

/** A listed post as one locale's page sees it: no body, reading time worked out already. */
export type LocalizedListPost = Omit<LocalizedPost, "content" | "faq"> & { readingMinutes: number };
