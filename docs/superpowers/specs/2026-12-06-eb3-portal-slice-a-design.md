# EB-3 Client Portal — Slice A: shell, Overview, Case Details

Date: 2026-12-06 · Status: draft for owner review · Apps: `website` (portal) + `internal_app` (staff editors, migration 026)

Parent request: "Manna One Solution — Client Portal UX/UI Upgrade" (owner prompt 2026-12-05). That request is split into slices; this spec covers slice A only.

| Slice | Scope | Status |
|---|---|---|
| **A** | Portal shell, Overview, Case Details (timeline, employment, case information) + staff editors | this spec |
| B | Document Center (versions, private storage, upload/download, staff review) | later |
| C | Family (extend `eb3_dependents`, passport protection, age) | later |
| D | Messages, Activity history, notifications | later |
| E | My Profile | later |
| F | Same tracking for other services (LLC, tax filing, bank, website) | later |

## 1. Understanding (agreed with owner)

- **Goal:** an EB-3 client signs in and immediately sees where the case stands, what is done, what is happening now, who sponsors them, and their key dates and numbers. Staff keep everything up to date in the internal app.
- **Constraint (owner 2026-12-05):** the database stays in sync with the internal app. Migrations live in `apps/internal_app/supabase/migrations/` (next number 026). Every new field or table the portal shows has a staff editor in the internal app, built in the same slice. No duplicate tables.
- **Single place for staff:** staff change the case only on the internal app EB-3 case page. No parallel milestone table to keep in step.
- **14 milestones** as in the prompt; progress is a phase indicator plus completed-milestone count, never a percentage, never a processing-time estimate.
- **Other clients unchanged:** clients with no EB-3 case keep today's single-page portal until slice F. Existing booking links and service suggestions are preserved.
- **Out of scope for A:** documents, family detail, messages, profile page, notifications, other-service tracking, CSPA calculations, any legal-advice logic.

## 2. Data model (migration 026)

### 2.1 Stages = the 14 milestones

`eb3_cases.stage` stays the one control staff use (stage menu, Kanban). Add three stage keys to the CHECK constraint and to `src/lib/eb3/stages.ts` (the migration test keeps the two lists equal):

`ds260_submitted`, `dq`, `interview_scheduled`.

Order and phases shown to the client:

| Phase | Milestones (stage keys) |
|---|---|
| 1 Employer & PERM | `screening`, `contract`, `employer_match`, `perm_filed`, `perm_approved` |
| 2 USCIS | `i140_filed`, `i140_approved` |
| 3 NVC & Consular (`vn_consular`) | `nvc`, `ds260_submitted`, `dq`, `interview_scheduled`, `consular_interview`, `visa_issued`, `entered_us` |
| 3 Adjustment of status (`us_aos`) | `i485_filed`, `biometrics_interview`, `green_card` (unchanged) |

- `waiting_pd` is not a milestone on the client side. Staff keep the stage; the portal shows it as a banner "Waiting for Priority Date" between phase 2 and 3. `on_hold` shows a hold banner; `cancelled` shows a closed-case state.
- `consular_interview` is relabelled **Interview completed**. The migration moves rows currently at `consular_interview` to `interview_scheduled` so no case is silently mislabelled.
- Path constraint `eb3_cases_stage_on_path` is extended: the three new keys require `path = 'vn_consular'`.
- Internal app impact: `stages.ts` (lists, labels, tones), Kanban columns (+3), stage menu, inline cells, peek, tests (`stages.test.ts`, `migration.test.ts`).

A milestone is **completed** when it is before the current stage on the case's path, **current** when it is the stage, **upcoming** otherwise. Overlay flags (2.2) can override the display.

### 2.2 `eb3_milestones` (overlay, not a second source of truth)

| Column | Notes |
|---|---|
| `eb3_case_id` | FK `eb3_cases` ON DELETE CASCADE |
| `stage` | one of the stage keys; PK `(eb3_case_id, stage)` |
| `flag` | nullable: `waiting_government`, `action_required`, `on_hold`, `not_applicable` |
| `completed_on` | nullable date, staff override of the default date |
| `client_note` | nullable, ≤ 2000 chars, shown to the client |
| `internal_note` | nullable, ≤ 2000 chars, never leaves the database |
| `updated_by`, `updated_at` | audit |

- A row exists only when staff set something. No row = plain status from the stage.
- `not_applicable` (e.g. DQ) removes the milestone from the progress count.
- Default completion date, in order: `completed_on` → the real filing/approval date where one exists (`perm_filed_on`, `perm_approved_on`, `i140_filed_on`, `i140_approved_on`) → the time of the `stage_change` event that moved the case past it.
- Every save writes one staff-only `eb3_events` row (new kind `milestone_update`, new column `milestone_stage`, `client_visible` always false; the body says what changed but never contains note text) so history is preserved. Clients get milestone client notes straight from `eb3_milestones` through the RPC, not through events. The `eb3_events_kind_check` and `eb3_events_shape` CHECKs are extended accordingly.
- RLS like 021: staff + admin SELECT/INSERT/UPDATE, admin DELETE; `REVOKE ALL … FROM anon, PUBLIC`; clients never read the table directly.

### 2.3 New columns on `eb3_cases`

Follows the existing architecture (case facts live on the case row, edited in field groups) rather than a separate identifiers table.

- Employment: `employer_address`, `employer_city`, `employer_zip`, `work_location` (text, defaults to employer city/state in display), `work_schedule` (`full_time`/`part_time`/other text), `hours_per_week` (numeric), `soc_code`, `job_description` (≤ 5000), `employer_matched_on` (date).
- DOL/PERM: `perm_case_number`, `eta9089_filed_on`, `perm_expires_on`, `perm_status` (free text ≤ 200). Certification date reuses `perm_approved_on`.
- USCIS: `uscis_status` (free text ≤ 200), `i140_notice_on` (date). Receipt/dates reuse existing columns.
- NVC: `nvc_created_on`, `nvc_invoice_id`, `ds260_status`, `dq_on`.
- Consular: `embassy`, `interview_on` (date), `interview_status`, `visa_issued_on`.
- All nullable; none required at creation. Length CHECKs like the existing columns.
- Wage stays `wage_amount` + `wage_unit` (separate, hour/year).
- Internal app: new field groups in `lib/eb3/fields.ts` + `validation.ts` + `eb3-db.ts` + the case page forms (Employment, PERM, USCIS, NVC, Consular), plus the milestone editor inside `Eb3Timeline`.

### 2.4 Client-visible stage changes

Today `eb3_events.client_visible` defaults to false and only staff-ticked notes reach the client, so stage changes are invisible to clients. For Recent Activity this slice makes `stage_change` events client-visible: the `eb3_cases_log_stage` trigger inserts them with `client_visible = true`, and 026 backfills existing `stage_change` rows. Notes remain opt-in. **To confirm in review.**

## 3. Portal read path

- Extend `portal_my_services()` (additive keys only; old `PortalView` ignores them). Per EB-3 case it adds: employment fields, identifier fields, per-milestone overlay (`flag`, `completed_on`, `client_note` — never `internal_note`), dependent count (`eb3_dependents` rows + 1 principal), last-updated timestamp, and the visible events. `CREATE OR REPLACE` keeps `REVOKE … FROM PUBLIC, anon` / `GRANT … TO authenticated`.
- No new direct table grants to `authenticated` for clients. Identifiers (PERM / I-140 / NVC numbers) go only to the client who owns the case and are not logged.
- `website/src/lib/portal/types.ts` gains the new shapes; `parsePortalData` stays defensive (never trusts presence).
- One fetch in the portal layout (context provider), shared by Overview and Case Details.

## 4. Portal UI (website)

Routes under `/[locale]/portal`: `/` (Overview), `/case` (Case Details). `portal/claim` unchanged.

- **Shell:** shown only when the data has ≥ 1 EB-3 case. Left sidebar on desktop, horizontally scrollable tabs on mobile, under the unchanged site header. Nav lists only built pages (Overview, Case Details); later slices add theirs. Clients without EB-3 render today's `PortalView`.
- Several EB-3 cases: a case picker above the page content; the selection lives in the portal provider state (not the URL, which would force a Suspense boundary), defaulting to the newest case.
- **Overview** (order): welcome + status badge + last updated · progress card (3-phase indicator, current stage, "Phase x of 3", "n of m milestones", one-sentence stage explanation; hold / waiting-PD banners) · stat cards: Current Stage, Family Members, Pending Actions (= milestones flagged `action_required`); Documents Received is added in slice B, no fake zero · Next Action (only when any exist; links to the milestone) · Recent Activity (latest 5 visible events + milestone client notes) · compact "Explore Other Manna Services" (existing suggestions + Calendly).
- **Case Details**, three tabs:
  - *Progress Tracker:* phases as accordion (current phase open); per milestone icon, status, completed date, description, Manna's note; Case Summary card on the right.
  - *Employment:* title, employer, address, work location, wage (`$15.00 / hour`), schedule, SOC, description (expandable), employer-matched date. Only fields that exist are shown; section hidden until there is any data.
  - *Case Information:* sections by agency — DOL/PERM, Priority Date, USCIS/I-140, NVC, Consular. A section appears once the case reaches its stage. Empty fields show labels (`Not Yet Filed`, `Not Yet Assigned`, `Pending`, `Awaiting Approval`), never blanks and never invented values.
- **Priority Date:** `priority_date` if staff set it; otherwise `perm_filed_on`/`eta9089_filed_on`, labelled "Established by PERM filing date"; otherwise "Not Yet Established". PERM filing, PERM approval, I-140 filing and Priority Date remain separate fields.
- **Progress calculation:** completed applicable milestones ÷ applicable milestones on the case's path; `not_applicable` excluded; shown as a count, not a percentage.
- States: skeleton while loading, error panel with retry (reuses `copy.loadError`), empty states ("Your NVC information is not available yet."). All copy in `copy.ts` for `vi` and `en`.
- Visuals: existing Manna tokens (teal primary, charcoal text, thin borders, rounded cards, no gradients), one shared status-badge style. Single column and no horizontal overflow on mobile.

## 5. Security

- Client reads only through the RPC; ownership is `clients.user_id = auth.uid()` as in migration 025.
- `internal_note` and internal-only events never appear in RPC output.
- New table follows lessons of 009/025: every policy uses `is_staff_or_admin()`; `authenticated` is not staff; `REVOKE ALL … FROM anon, PUBLIC`.
- Staff-only writes to milestones and all new columns (existing `eb3_cases` UPDATE policy).

## 6. Testing and verification

- Unit: milestone derivation per path (completed/current/upcoming), overlay flags, `not_applicable` exclusion, default date resolution, Priority Date rule, progress count, wage formatting, empty-state labels.
- Migration/contract tests (extend `migration.test.ts`): stage lists equal TS and SQL, path constraint covers new keys, RPC never selects `internal_note`.
- Component tests: Overview and Case Details with full data, minimal data (stage only), on hold, waiting-PD, no EB-3 (old view still renders), error state.
- Prod verification before declaring done (owner applies 026 in the SQL editor if MCP apply is declined): rollback-transaction role matrix — stranger sees nothing, client sees only own case, `internal_note` absent, staff can edit, client cannot write.
- Visual check desktop + mobile with a seeded test case; confirm old portal, booking links and site navigation unchanged.
- ROADMAP: add the slice A entry and the owner to-dos (apply 026, check with a test client) in `docs/ROADMAP.md` when done.

## 7. Risks

- Adding stages touches several staff screens; covered by the migration test and a manual Kanban check.
- Making stage changes client-visible changes what existing clients with EB-3 cases see (history of moves); confirmed in review (2.4).
- Free-text `perm_status` / `uscis_status` rely on staff typing; no automated government-status lookup in this slice.
