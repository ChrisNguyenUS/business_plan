# Service pages SEO: Di trú, EB-3, Công hàm độc thân, tên Manna

**Goal:** Make Google show mannaos.com for the company's own services, not only for blog posts. Today (GSC, last 3 months): 197 clicks, 19,285 impressions, almost all from blog posts. EB-3 queries sit at position 20–38, immigration doc-prep queries do not appear, `/vi/services/immigration` is not indexed, and the brand query "manna one" sits at position 9.

**Owner input 2026-12-30:**
- Brand: short name **Manna**, full name **Manna One Solution**.
- Manna does the **công hàm độc thân** (single status paperwork for marrying in Vietnam) for clients. It needs its own service page.

**Rules for all copy** (unchanged):
- Not a law firm, no legal advice.
- Never "expert / chuyên gia".
- No Manna service prices; government fees are fine with a source and a check date.
- Immigration is online nationwide; some states regulate non-attorney immigration help (existing scope note stays).
- Never name the EB-3 partner.
- VI and EN for every page.
- Use the stop-slop skill on the copy.

**Where things live:**
- Service pages: `apps/website/src/app/[locale]/services/...`
- Copy: `apps/website/src/messages/{vi,en}.json`. Supabase `site_content` row `services` overrides `immigration_desc` and `immigration_offerings`, so that row must be updated too, or the new copy will not show.
- Organization JSON-LD: `apps/website/src/lib/seo/json-ld.ts`.

---

## Task 1: Brand name "Manna" (small)

- `json-ld.ts`: `alternateName` becomes `["Manna", "Manna One", "MannaOS"]`.
- Page title suffix stays "Manna One Solution". The home page title becomes "Manna One Solution (Manna): hồ sơ di trú, thuế, bảo hiểm" (and the EN version), so "Manna" appears once on the home page.
- About page: the first paragraph says "Manna One Solution (Manna)".
- Test: the JSON-LD test asserts `alternateName`.

## Task 2: Rewrite the Dịch vụ Di trú page (main task)

Target searches: "dịch vụ làm hồ sơ di trú", "điền đơn USCIS tiếng Việt", "làm hồ sơ N-400", "immigration form preparation Vietnamese".

- **Title:** "Dịch vụ làm hồ sơ di trú bằng tiếng Việt | Manna One Solution"
  - EN: "Immigration Form Preparation in Vietnamese | Manna One Solution"
- **H1:** "Làm hồ sơ di trú bằng tiếng Việt, online toàn nước Mỹ"
- **New sections:**
  1. **Short intro:** what Manna does (prepare and fill USCIS forms, check the document list, print and mail, or file online). What Manna does not do: legal advice, representing you in front of USCIS.
  2. **One card per form** (6–8 forms):
     - N-400
     - I-130
     - I-485
     - I-90
     - I-751
     - I-765
     - I-131
     - I-864

     Each card has 2 lines (what the form is for, who files it), a link to the matching blog post, and the USCIS fee with a link to USCIS G-1055 and a check date. No Manna fee.
  3. **How it works in 4 steps:** free consultation, send documents, Manna prepares and you review, you sign and file.
  4. **EB-3 card** (kept, as now).
  5. **Công hàm độc thân card**, linking to the page from Task 4.
  6. **FAQ** (5–6 questions):
     - Is Manna a law firm?
     - Which states can you serve?
     - Do I file online or by mail?
     - Who decides my case?
     - What if I get an RFE?
     - …

     Rendered with FAQPage JSON-LD the same way as other service pages.
- **Code:**
  - Move the page to `ServicePageTemplate`, or extend the template if it lacks per-form cards. Rule of three: build a form-card list only if `ServicePageTemplate` cannot already render it.
  - New keys in vi/en.json: `immigration_forms[]` = {form, title, desc, blog_slug, uscis_fee, fee_checked}.
- **DB:** update `site_content.services`:
  - `immigration_desc` gets the new copy.
  - `immigration_offerings` is replaced by the form list. The admin list must keep working, so check `apps/website/src/app/[locale]/admin` for that editor before changing the shape.
- **Remove the stale offerings:**
  - "Gia hạn Visa" / "Visa Renewal" and "Visa Du học" are not USCIS form prep. Ask the owner before deleting them; they may be real services.
- **Tests:** page renders all form cards in both locales; no `$` amount without the word "USCIS"; JSON-LD has Service + FAQPage.

## Task 3: EB-3 page tweaks (small)

- H1 gets the keyword: "Định cư Mỹ diện EB-3: làm việc tại Mỹ, mở cơ hội cho cả gia đình" (EN: "EB-3 green card: work in the U.S. and bring your family").
- **Links into the EB-3 page** from the 7 EB-3 blog posts:
  - chi phí
  - PERM
  - lừa đảo
  - chờ bao lâu
  - lao động phổ thông
  - after I-140
  - interview HCMC

  Each gets one in-text link with descriptive anchor text, for example "dịch vụ hồ sơ EB-3 của Manna". This is a DB content update of `blog_posts.content_*`. Use one SQL per post and verify with an md5 diff.
- **Blog "EB-3 costs: who pays" (position 18):**
  - Add a table of government fees (PERM has no DOL fee; I-140, I-485 or DS-260, medical exam), each with its source.
  - Add who pays what by law (the employer pays PERM costs, per 20 CFR 656.12).
  - No Manna or partner prices.

## Task 4: New Công hàm độc thân service page

- **URL:** `/{vi,en}/services/personal-documents/single-status-certificate`. Same path in both locales, like EB-3.
- **Title:**
  - VI: "Dịch vụ làm công hàm độc thân ở Mỹ để về Việt Nam kết hôn | Manna One Solution"
  - EN: "Single Status Certificate for Marriage in Vietnam | Manna One Solution"
- **Research first (blocking):** check the current process on official sources only:
  - Vietnam Embassy in Washington DC and the Consulates in San Francisco and Houston
  - the relevant Secretary of State for authentication
  - U.S. State Department pages on Vietnam marriage

  Write the steps and any government fees with their source and check date in `docs/content/services/single-status-certificate.md` before writing page copy. If a source is blocked (403), the owner confirms the steps; no guessing.
- **Sections:**
  - Who needs it: U.S. citizens and green card holders marrying in Vietnam.
  - The document list.
  - What Manna does: prepare the affidavit, arrange notary, send for state authentication and consular legalization, and track it. Confirm this list with the owner.
  - Rough timing from official sources.
  - FAQ.
  - CTA to the contact page with the service preselected, if the contact form supports it.
- **Links:**
  - From the blog post `cong-ham-doc-than` (the top-traffic post, 22 clicks) and its EN pair, one link each.
  - From the Personal Documents page and the Immigration page.
  - From the home page "services" list, if there is room.
- **Also:**
  - Sitemap entry for both locales.
  - Service JSON-LD (provider = Organization @id).
  - Cover/OG image: reuse the blog cover for now.
- **Tests:** route renders in both locales, it is in the sitemap, and canonical + hreflang are correct.

## Task 5: Verify, ship, index

- `npm test`, `tsc`, lint in `apps/website`.
- Check in the browser at mobile and desktop widths.
- Commit per task (atomic).
- Push, wait for deploy, then curl each changed URL for 200 + title.
- **GSC:** request indexing for the 2 immigration pages, the EB-3 page (VI/EN) and the 2 công hàm pages. That is 6 requests, under the daily quota.
- **ROADMAP:** add an entry under the 2026-12 SEO work.

## Owner-only (outside code)

- Google Business Profile named "Manna One Solution". List these services:
  - Di trú
  - EB-3
  - Công hàm độc thân
  - Thuế
  - Bảo hiểm (Texas)

  Link each to its page.
- Facebook page "About": link to the 3 service pages.
- Confirm:
  - (a) what Manna does in the công hàm process
  - (b) whether "Gia hạn Visa" and "Visa Du học" are real services

## Order

Task 1 → Task 4 research (start early, it may wait on sources) → Task 2 → Task 3 → Task 4 page → Task 5.
Estimated size: Task 2 and Task 4 are the large ones; Tasks 1 and 3 are small.
