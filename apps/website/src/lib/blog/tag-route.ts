import { isValidLocale, type Locale } from "@/lib/i18n/config";
import { localesWithTag, postsForTag } from "./post-locale";
import { listPublishedPosts } from "./queries";
import { tagBySlug, tagPath, type BlogTag } from "./tags";
import type { BlogListRow, LocalizedListPost } from "./types";

export interface TagPageData {
  locale: Locale;
  tag: BlogTag;
  posts: LocalizedListPost[];
  localesWithPosts: Locale[];
  rows: BlogListRow[];
}

/**
 * A hashtag URL typed or linked in the wrong language (/en/blog/chu-de/<vi slug>,
 * /vi/blog/topics/<en slug>) points to the same hashtag in that locale; returns its path, else null.
 */
export function wrongLocaleTagPath(localeParam: string, slug: string, expected: Locale): string | null {
  if (!isValidLocale(localeParam) || localeParam === expected) return null;
  const tag = tagBySlug(expected, slug);
  return tag ? tagPath(localeParam, tag.key) : null;
}

/** Data for /vi/blog/chu-de/<slug> or /en/blog/topics/<slug>; null means 404. */
export async function loadTagPage(localeParam: string, slug: string, expected: Locale): Promise<TagPageData | null> {
  if (!isValidLocale(localeParam) || localeParam !== expected) return null;
  const tag = tagBySlug(expected, slug);
  if (!tag) return null;
  let rows: BlogListRow[];
  try {
    rows = await listPublishedPosts();
  } catch (error) {
    console.error(`blog tag page: posts unavailable (${error instanceof Error ? error.message : String(error)})`);
    return null;
  }
  const posts = postsForTag(rows, tag.key, expected);
  if (posts.length === 0) return null;
  return { locale: expected, tag, posts, localesWithPosts: localesWithTag(rows, tag.key), rows };
}
