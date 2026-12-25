import type { Locale } from "@/lib/i18n/config";
import { blogPostPath, localizeListPost } from "./post-locale";
import type { BlogListRow, LocalizedListPost, LocalizedPost } from "./types";

/**
 * Posts to suggest under `current`: 2 points per shared hashtag, 1 for the same
 * category, newest first on ties. Posts the body already links to are skipped so
 * the section adds new internal links instead of repeating them.
 */
export function relatedPosts(current: LocalizedPost, candidates: LocalizedListPost[], limit = 3): LocalizedListPost[] {
  const tags = new Set(current.tags);
  return candidates
    .filter((p) => p.id !== current.id && !current.content.includes(`](${blogPostPath(p.locale, p.slug)})`))
    .map((p) => ({ p, score: p.tags.filter((t) => tags.has(t)).length * 2 + (p.category === current.category ? 1 : 0) }))
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score || b.p.publishedAt.localeCompare(a.p.publishedAt))
    .slice(0, limit)
    .map((x) => x.p);
}

/**
 * Homepage picks, by Vietnamese slug, best first. Chosen from Search Console
 * (2026-12-01): the posts with the most clicks and impressions.
 */
export const FEATURED_SLUGS_VI = [
  "cong-ham-doc-than",
  "bao-lanh-vo-chong-sang-my",
  "bao-lanh-cha-me-sang-my",
  "gui-tien-ve-viet-nam-thue-my",
  "real-id-bang-lai-xe-nguoi-moi-sang-my",
  "thi-quoc-tich-my-cho-nguoi-tren-65-tuoi",
];

/** `slugsVi` in order, in `locale`; posts missing or not written in that language are skipped. */
export function featuredPosts(rows: BlogListRow[], locale: Locale, slugsVi: string[] = FEATURED_SLUGS_VI): LocalizedListPost[] {
  return slugsVi.flatMap((slug) => {
    const row = rows.find((r) => r.slug_vi === slug);
    return (row && localizeListPost(row, locale)) ?? [];
  });
}
