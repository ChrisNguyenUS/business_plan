import Link from "next/link";
import Image from "next/image";
import { notFound, permanentRedirect } from "next/navigation";
import { isValidLocale, type Locale } from "@/lib/i18n/config";
import { getDictionary } from "@/lib/i18n/get-dictionary";
import { findPublishedPostsBySlug, listPublishedPosts } from "@/lib/blog/queries";
import { localizeListPost, resolvePostRoute } from "@/lib/blog/post-locale";
import { relatedPosts } from "@/lib/blog/related";
import { BlogCardGrid, toBlogCard } from "@/components/blog/BlogCardGrid";
import { postJsonLd, postMetadata } from "@/lib/blog/post-seo";
import { BLOG_LABELS, CATEGORY_LABELS, formatPostDate } from "@/lib/blog/labels";
import { tagPath, tagsForPost } from "@/lib/blog/tags";
import { serializeJsonLd } from "@/lib/seo/json-ld";
import { PostBody } from "@/components/blog/PostBody";
import Eb3MessengerButton from "@/components/services/Eb3MessengerButton";
import { isAllowedCoverUrl } from "@/lib/blog/cover";
import { postCta } from "@/lib/blog/post-cta";
import { SINGLE_STATUS_PATH } from "@/lib/seo/single-status-json-ld";

type Props = { params: Promise<{ locale: string; slug: string }> };

async function route(params: Props["params"]) {
  const { locale, slug } = await params;
  if (!isValidLocale(locale)) notFound();
  return resolvePostRoute(await findPublishedPostsBySlug(slug), locale, slug);
}

export async function generateMetadata({ params }: Props) {
  const r = await route(params);
  return r.kind === "render" ? postMetadata(r.post) : {};
}

export default async function BlogPostPage({ params }: Props) {
  const r = await route(params);
  if (r.kind === "redirect") permanentRedirect(r.to);
  if (r.kind === "not-found") notFound();
  const post = r.post;
  const locale: Locale = post.locale;
  const t = BLOG_LABELS[locale];
  const postTags = tagsForPost(post.tags);
  const d = await getDictionary(locale);
  const cta = postCta(post);
  const related = relatedPosts(post, (await listPublishedPosts()).flatMap((r) => localizeListPost(r, locale) ?? []));

  return (
    <div className="py-16 lg:py-24">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: serializeJsonLd(postJsonLd(post)) }} />
      <article className="max-w-3xl mx-auto px-4 sm:px-6 lg:px-8">
        <nav aria-label="Breadcrumb" className="text-sm text-muted-foreground mb-6">
          <Link href={`/${locale}`} className="hover:text-primary">{t.home}</Link>
          <span className="mx-2">›</span>
          <Link href={`/${locale}/blog`} className="hover:text-primary">{t.blog}</Link>
          <span className="mx-2">›</span>
          <span aria-current="page" className="text-charcoal">{post.title}</span>
        </nav>

        <h1 className="text-3xl lg:text-4xl font-bold text-charcoal mb-4 leading-tight">{post.title}</h1>
        <p className="text-sm text-muted-foreground mb-8">
          {t.by} {post.authorName} · {t.published} {formatPostDate(post.publishedAt, locale)} · {t.updated}{" "}
          {formatPostDate(post.updatedAt, locale)}
        </p>
        {postTags.length > 0 && (
          <ul className="flex flex-wrap gap-2 -mt-4 mb-8" aria-label={t.tagsLabel}>
            {postTags.map((tag) => (
              <li key={tag.key}>
                <Link
                  href={tagPath(locale, tag.key)}
                  className="inline-block rounded-full bg-teal-light px-3 py-1 text-sm font-medium text-primary hover:bg-primary/10"
                >
                  #{tag.label[locale]}
                </Link>
              </li>
            ))}
          </ul>
        )}

        {post.coverImageUrl && isAllowedCoverUrl(post.coverImageUrl) && (
          <div className="rounded-2xl overflow-hidden mb-8 relative aspect-[1200/630]">
            <Image src={post.coverImageUrl} alt={post.title} fill priority sizes="(min-width: 768px) 768px, 100vw" className="object-cover" />
          </div>
        )}

        <div className="prose prose-lg max-w-none prose-headings:text-charcoal prose-h2:mt-12 prose-h2:text-2xl prose-h3:text-xl prose-p:text-muted-foreground prose-li:text-muted-foreground prose-li:marker:text-primary prose-strong:text-charcoal prose-a:text-primary prose-a:font-medium prose-table:my-0 prose-table:text-base prose-th:bg-muted prose-th:px-3 prose-th:py-2 prose-td:px-3 prose-blockquote:not-italic prose-blockquote:font-normal prose-blockquote:border-primary prose-blockquote:bg-primary/5 prose-blockquote:py-1 prose-blockquote:rounded-r-lg [&_blockquote_p]:before:content-none [&_blockquote_p]:after:content-none">
          <PostBody markdown={post.content} />
        </div>

        {post.faq.length > 0 && (
          <section className="mt-12">
            <h2 className="text-2xl font-bold text-charcoal mb-4">{t.faq}</h2>
            <div className="space-y-3">
              {post.faq.map((f, i) => (
                <details key={i} className="rounded-xl border border-border p-4 [&::-webkit-details-marker]:hidden">
                  <summary className="font-semibold text-charcoal cursor-pointer">{f.q}</summary>
                  <p className="mt-2 text-muted-foreground">{f.a}</p>
                </details>
              ))}
            </div>
          </section>
        )}

        {(cta === "single-status" || cta === "documents") && (
          <div className="mt-10 rounded-2xl border border-primary/20 bg-teal-light p-8 text-center">
            <h2 className="text-xl font-bold text-charcoal mb-2">
              {cta === "single-status" ? d.single_status.card_title : d.personal_title}
            </h2>
            <p className="text-muted-foreground text-sm mb-6">
              {cta === "single-status" ? d.single_status.card_desc : d.personal_desc}
            </p>
            <div className="flex flex-col sm:flex-row gap-3 justify-center">
              <Link
                href={`/${locale}${cta === "single-status" ? SINGLE_STATUS_PATH : "/services/personal-documents"}`}
                className="rounded-full bg-primary px-6 py-2.5 text-sm font-semibold text-white hover:bg-teal-dark"
              >
                {d.single_status.card_cta}
              </Link>
              <Link
                href={`/${locale}/contact`}
                className="rounded-full border border-primary/30 bg-white px-6 py-2.5 text-sm font-semibold text-primary hover:bg-primary/5"
              >
                {d.services_cta}
              </Link>
            </div>
          </div>
        )}

        {(cta === "eb3" || cta === "n400") && (
          <>
            <p className="mt-10 rounded-xl border border-border bg-muted/40 px-4 py-3 text-sm text-muted-foreground leading-relaxed">
              {d.immigration_scope_note}
            </p>
            {cta === "eb3" ? (
              <div className="mt-8 rounded-2xl border border-primary/20 bg-teal-light p-8 text-center">
                <h2 className="text-xl font-bold text-charcoal mb-2">{d.eb3.featured_title}</h2>
                <p className="text-muted-foreground text-sm mb-6">{d.eb3.featured_desc}</p>
                <div className="flex flex-col sm:flex-row gap-3 justify-center">
                  <Eb3MessengerButton label={d.eb3.jobs.empty_cta} />
                  <Link
                    href={`/${locale}/services/immigration/eb3#eb3-check`}
                    className="inline-flex items-center justify-center rounded-full border border-primary/30 bg-white px-6 h-11 text-sm font-semibold text-primary hover:bg-primary/5"
                  >
                    {d.eb3.sticky_cta}
                  </Link>
                </div>
              </div>
            ) : (
            <div className="mt-8 rounded-2xl border border-primary/20 bg-teal-light p-8 text-center">
              <h2 className="text-xl font-bold text-charcoal mb-2">{t.ctaTitle}</h2>
              <p className="text-muted-foreground text-sm mb-6">{t.ctaBody}</p>
              <div className="flex flex-col sm:flex-row gap-3 justify-center">
                <Link href="/n400ready" className="rounded-full bg-primary px-6 py-2.5 text-sm font-semibold text-white hover:bg-teal-dark">
                  {t.ctaApp}
                </Link>
                <Link
                  href={`/${locale}/services/immigration`}
                  className="rounded-full border border-primary/30 bg-white px-6 py-2.5 text-sm font-semibold text-primary hover:bg-primary/5"
                >
                  {t.ctaService}
                </Link>
              </div>
            </div>
            )}
          </>
        )}
      </article>

      {related.length > 0 && (
        <section aria-labelledby="related-posts" className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 mt-16">
          <h2 id="related-posts" className="text-2xl font-bold text-charcoal mb-6">{t.relatedPosts}</h2>
          <BlogCardGrid cards={related.map((p) => toBlogCard(p, locale))} categoryLabels={CATEGORY_LABELS[locale]} minReadLabel={t.minRead} />
        </section>
      )}
    </div>
  );
}
