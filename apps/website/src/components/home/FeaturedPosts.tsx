import Link from "next/link";
import { ArrowRight } from "lucide-react";
import type { Locale } from "@/lib/i18n/config";
import { BLOG_LABELS, CATEGORY_LABELS } from "@/lib/blog/labels";
import { listPublishedPosts } from "@/lib/blog/queries";
import { featuredPosts } from "@/lib/blog/related";
import { BlogCardGrid, toBlogCard } from "@/components/blog/BlogCardGrid";

/** Most-read guides on the homepage. Hidden if the blog can't be loaded: the homepage must not fail because of it. */
export default async function FeaturedPosts({ locale }: { locale: Locale }) {
  const posts = featuredPosts(await listPublishedPosts().catch(() => []), locale);
  if (posts.length === 0) return null;
  const t = BLOG_LABELS[locale];

  return (
    <section aria-labelledby="featured-posts" className="py-16 lg:py-20 bg-white">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-3 mb-10">
          <div>
            <h2 id="featured-posts" className="text-3xl lg:text-4xl font-bold text-charcoal">{t.featuredTitle}</h2>
            <p className="mt-2 text-muted-foreground text-lg">{t.featuredSub}</p>
          </div>
          <Link href={`/${locale}/blog`} className="inline-flex items-center gap-1.5 font-semibold text-primary hover:underline">
            {t.featuredAll}
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </Link>
        </div>
        <BlogCardGrid cards={posts.map((p) => toBlogCard(p, locale))} categoryLabels={CATEGORY_LABELS[locale]} minReadLabel={t.minRead} />
      </div>
    </section>
  );
}
