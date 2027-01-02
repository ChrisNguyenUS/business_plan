import type { LocalizedPost } from "./types";

export type PostCta = "eb3" | "n400" | "single-status" | "documents";

/** Posts about single status paperwork for marrying in Vietnam (keyed by Vietnamese slug). */
const SINGLE_STATUS_POSTS = new Set([
  "cong-ham-doc-than",
  "affidavit-of-single-status-la-gi",
  "giay-xac-nhan-khong-co-ho-so-ket-hon",
  "xac-nhan-tinh-trang-hon-nhan-tai-dai-su-quan",
]);

/**
 * Which call to action closes a post. Single status posts point to that
 * service, other document posts to personal documents, EB-3 posts to the
 * EB-3 screening and the rest of immigration to N400 Ready.
 */
export function postCta(post: Pick<LocalizedPost, "category" | "tags" | "slugs">): PostCta | null {
  if (post.slugs.vi && SINGLE_STATUS_POSTS.has(post.slugs.vi)) return "single-status";
  if (post.category === "documents") return "documents";
  if (post.category !== "immigration") return null;
  return post.tags.includes("eb3") ? "eb3" : "n400";
}
