---
name: mannaos-blog-posts
description: Use when writing, rewriting or retitling a mannaos.com blog post (docs/content/blog/{vi,en}/*.md or the blog_posts table), choosing its title, excerpt, category or call to action, or syncing it to the database, so titles match what people search and the post sends readers to the right Manna service
---

# mannaos.com blog posts

House rules for every post. They come from mistakes found in Search Console (log: `docs/content/seo/changelog.md`). Use with `stop-slop` for the prose and `blog-cover-thumbnails` for the cover.

## Content rules (never break)

- Manna One Solution is not a law firm and gives no legal advice. Never call Manna "chuyên gia" or "expert".
- Never publish Manna's own prices. Government fees only with a linked source and a check date.
- Every number needs an official source (USCIS, DOS, IRS, SSA, state agency). A third-party blog is not a source. If no official number exists, say it varies and link the official page (example: USCIS Processing Times, not "13 tháng" from Boundless).
- Never name the EB-3 partner.
- No em dashes. Plain Vietnamese.
- Frontmatter: `slug_vi, slug_en, title_vi|title_en, excerpt_vi|excerpt_en, category, checked_on`. The FAQ is the last section (`## Câu hỏi thường gặp` / `## Frequently asked questions`, questions as `###`).

## Title (title_vi / title_en)

The title is the H1 and the Google `<title>` (`postMetadata` in `apps/website/src/lib/blog/post-seo.ts`). The brand suffix " | Manna One Solution" is added only when the total fits 60 characters.

1. **Look at the real queries first.** In Search Console, filter Pages by the post URL and read its queries. If the post is new, use Google autocomplete and People Also Ask in the target language.
2. **Start with the exact words people type**, in their language and mix: Vietnamese readers type "notary public là gì", "SSN là gì", "400/65", "mã số ein tại mỹ". Put that phrase first, then a question mark if it is a question.
3. **Cover the main variants** people use for the same thing: the form number and the category ("N-400 diện 65/20"), the plain name and the term ("EIN là gì? Mã số thuế công ty ở Mỹ"), the word "documents" when people search "documents for a newborn".
4. **Then give the reason to click:** the action or the answer shape ("3 bước, chờ bao lâu", "xin miễn phí", "How Long It Takes").
5. **50–60 characters.** Count them. Over 60 gets cut on Google.

Failures this rule fixes (December 2026, page one, 0 clicks):

| Bad | Why | Good |
|---|---|---|
| Công chứng ở Mỹ (notary public): khác Việt Nam thế nào, phí ở Texas | Query "notary public là gì" (vị trí 3,9) not at the start | Notary public là gì? Công chứng ở Mỹ khác Việt Nam ra sao |
| Thi quốc tịch Mỹ trên 65 tuổi: miễn tiếng Anh, học 20 câu | People search "400/65"; no "N-400", no "65/20" | Thi quốc tịch Mỹ trên 65 tuổi (N-400 diện 65/20): học 20 câu |
| Newborn Birth Certificate and SSN: Steps and Wait Times | Misses "documents" and "how long" | Newborn Documents: Birth Certificate, SSN, How Long It Takes |

## Excerpt (excerpt_vi / excerpt_en)

The excerpt is the meta description under the title on Google.

- **140–160 characters.** Count them.
- First sentence answers the query directly (what it is, in one line).
- Then 1–2 concrete facts from the body that make the click worth it: a free/paid fact, a wait time, a deadline. The fact must appear in the body with its source.
- "X là gì" queries: Google's AI answer often satisfies the reader, so the excerpt must promise something the AI summary does not give (steps, the Texas fee, the deadline).

## Category and call to action

The box at the end of a post comes from `postCta()` in `apps/website/src/lib/blog/post-cta.ts`:

| Post | Box | Links to |
|---|---|---|
| Single status (slug_vi in `SINGLE_STATUS_POSTS`) | Công hàm độc thân để về Việt Nam kết hôn | /services/personal-documents/single-status-certificate |
| category `documents` | Giấy Tờ & Thủ Tục Cá Nhân | /services/personal-documents |
| category `immigration` + tag `eb3` | EB-3 | /services/immigration/eb3 |
| other `immigration` | N400 Ready | /n400ready, /services/immigration |
| tax, business, insurance, ai | none | |

- A new post about single status paperwork: add its slug_vi to `SINGLE_STATUS_POSTS` and to the test in `post-cta.test.ts`. Otherwise an immigration-category post shows the N400 box (this happened to cong-ham-doc-than, the top post, until 2027-01-02).
- Check the box fits the post. A box that sells another service is worse than none.
- In the body, link once to the matching service page with descriptive anchor text.

## Before proposing changes to a live post

- Read the current post (file and live page) before recommending a new section. Do not propose what it already covers (the spouse post already answered "giấy tờ gì / bao nhiêu tiền / mất bao lâu").
- Search Console numbers lag. Changes made in the last 2–4 weeks are not in them yet; check `docs/content/seo/changelog.md` for the date.

## Writing to the database

The live site reads `blog_posts` in Supabase, not the markdown files.

1. Read the row first and compare it to the file (title, excerpt, and md5 of the content). If they differ, the owner edited in Admin: stop and ask.
2. Update by `slug_vi` with PostgREST PATCH, using the service key from `apps/website/.env.local`. Never print the key.
3. Commit the markdown in the same change, push, then check the live `<title>` and `<meta name="description">` with curl.
4. The blog list is cached 24 h. Saving any post in Admin → Blog refreshes it.

## After publishing

- Request indexing in Search Console (URL Inspection → Request indexing). About 10 per day; the quota is a rolling 24 h, not midnight.
- New URLs are in `sitemap.xml` automatically; resubmit the sitemap when many posts go live at once.
- Add a row to `docs/content/seo/changelog.md`: date, page, old → new, the Search Console numbers that motivated it, commit.
