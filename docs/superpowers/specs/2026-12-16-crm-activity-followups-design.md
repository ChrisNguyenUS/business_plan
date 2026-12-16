# Manna CRM — Activity, follow-ups, customer notes (design)

Date: 2026-12-16 · App: `apps/crm` · DB: `apps/internal_app/supabase/migrations/041_crm_activity.sql`
Builds on: `2026-12-14-eb3-sales-crm-design.md` (038–040).

## Owner decisions (2026-12-16)

1. Follow-ups get their **own table** (task rows), not more columns on the prospect.
2. Times show in **each staff member's own time zone** (default America/Chicago).
3. A logged conversation **may be edited**; every edit keeps the old version.
4. Outcome "Từ chối" / "Số không hợp lệ" only **pre-selects** stage "Không tiếp tục" in the form; the user can untick it. Nothing changes stage automatically.

## What exists today

- `crm_prospects.next_follow_up_on` (date, no time, no owner, no history); `crm_log_interaction` replaces it on every log.
- `crm_prospects.notes` — one text column, overwritten on save.
- `crm_interactions.outcome` ∈ reached | no_answer | callback. Author may UPDATE own rows (admin all); no history.
- Timeline = interactions + `crm_stage_events` + "Tạo khách".
- "Today", overdue, due are computed in Chicago days.
- The AI-assistant branch (`claude/crm-ai-assistant`) uses `parseInteractionInput` with `next_follow_up_on` (date) and Chicago times. **Must keep working unchanged.**

## Data model — migration 041

### profiles.timezone
`text NOT NULL DEFAULT 'America/Chicago'`, CHECK in a short allow-list
(`America/Chicago`, `America/New_York`, `America/Denver`, `America/Los_Angeles`, `Asia/Ho_Chi_Minh`).
Set only through `crm_set_my_timezone(text)` (definer, `is_crm_user()`, updates `auth.uid()` row only) — `profiles` is shared with other apps, so no new column grant. `crm_team()` also returns `timezone`.

### crm_follow_ups (new)
| column | |
|---|---|
| id uuid PK | |
| prospect_id uuid FK crm_prospects ON DELETE CASCADE | |
| due_at timestamptz NOT NULL | |
| next_action text ≤ 200 | "Việc cần làm tiếp theo" |
| assigned_to uuid FK profiles ON DELETE SET NULL | defaults to prospect owner, else creator |
| status text | open · done · rescheduled · canceled |
| source_interaction_id uuid FK crm_interactions ON DELETE SET NULL | the log that created it |
| created_by, created_at, closed_by, closed_at | system |

- `UNIQUE (prospect_id) WHERE status = 'open'` → at most one active follow-up per customer (no duplicates, enforced by the DB).
- Reschedule = close the open row as `rescheduled` + insert a new open row, in one function → history kept.
- Completing = `done`. Never touches stage.
- RLS: CRM users SELECT; no direct INSERT/UPDATE/DELETE grants (admin DELETE only). Writes only through definer functions that check `is_crm_user()`:
  - `crm_schedule_follow_up(p_prospect_id, p_due_at, p_next_action)` — `p_due_at` NULL = cancel the open one ("Không hẹn").
  - `crm_complete_follow_up(p_follow_up_id)`.
- Denormalised for old readers: trigger keeps `crm_prospects.next_follow_up_on` (Chicago date of the open `due_at`) and new `next_follow_up_at`. Authenticated loses its write grant on `next_follow_up_on` (nothing in the app writes it directly; checked).
- Backfill: each prospect with `next_follow_up_on` → one open follow-up at 09:00 Chicago that day, `assigned_to` = owner.

### crm_interactions
- outcome CHECK adds `refused`, `invalid_number`.
- new `summary text ≤ 5000` ("Tóm tắt cuộc nói chuyện").
- new system column `edited_by`, set by trigger on UPDATE.
- **crm_interaction_revisions** (new): `interaction_id` FK CASCADE, `snapshot jsonb` (the old row), `edited_by`, `edited_at`. BEFORE UPDATE trigger (definer) writes it. CRM users SELECT; no write grants.

### Customer notes
- `crm_prospects.notes_updated_at`, `notes_updated_by` (system, set by trigger when `notes` changes).
- **crm_note_revisions** (new): `prospect_id` FK CASCADE, `notes` (old value), `edited_by`, `edited_at`. Same trigger. CRM users SELECT; no write grants.

### crm_log_interaction (replaced, same signature)
`p_interaction` gains optional `summary` and `follow_up: { due_at, next_action }`. Legacy `next_follow_up_on` (date) still accepted → due 09:00 in the caller's time zone. On every log: the open follow-up (if any) is closed as `done` (the contact handled it), then the new one (if given) is inserted. Absent both = no follow-up (same as today's "absent = clear").

All SECURITY DEFINER functions: `REVOKE … FROM PUBLIC, anon`; new tables: `REVOKE ALL FROM anon, authenticated` then grant exactly what is listed. Verified with the 4-role matrix (anon / N400 user / sales / admin) in a rolled-back transaction, as for 038–040.

## App

### Time zone
`lib/crm/tz.ts`: day number / format / "YYYY-MM-DDTHH:mm" input helpers parameterised by zone (generalises `chicagoDay`, `formatChicago`). The zone comes from `getMe()`. Small "Múi giờ" select in the sidebar footer. Chicago helpers stay for the AI branch.

### Log conversation sheet (redesign)
Compact, one column, sticky footer. Sections:
- **A Kết quả** (chips, required): Nói chuyện được · Không bắt máy · Hẹn gọi lại · Từ chối · Số không hợp lệ.
- **B Kênh** (chips): Gọi điện · Messenger · Zalo · Gặp trực tiếp.
- **C Nội dung** — only for Nói chuyện được / Hẹn gọi lại / Từ chối: chủ đề (multi chips), khách hỏi gì, tóm tắt, cần lưu ý. Hidden for Không bắt máy / Số không hợp lệ.
- **D Hẹn tiếp** (chips): 2 giờ nữa · Ngày mai (9:00) · 3 ngày nữa · 1 tuần nữa · Tùy chọn (date + time) · Không hẹn; shows the computed time. Defaults: Không bắt máy → Ngày mai; Nói chuyện được → 3 ngày nữa; Hẹn gọi lại → Tùy chọn and required (customer's time wins); Từ chối / Số không hợp lệ → Không hẹn. Optional "Việc cần làm tiếp theo" with 4 suggestion chips.
- **E Đổi bước** (optional, collapsed): Từ chối → pre-selects Không tiếp tục + lý do "declined"; Số không hợp lệ → Không tiếp tục + "other". Untickable.
- Time and duration fields move behind "Thêm chi tiết" (default now).
Target: Không bắt máy = 3 taps (kết quả → lưu, ngày mai preset); routine call ≈ 15–30 s.

### Customer detail page
Two columns as today.
- Left: Thông tin cơ bản, Gia đình (unchanged), **Ghi chú khách hàng** card with inline edit (Sửa → textarea → Lưu/Hủy, ⌘↩ saves), "Cập nhật lần cuối <time> bởi <name>", "Xem bản cũ (n)" dialog; **Lịch sử trao đổi** with filter chips Tất cả · Cuộc gọi · Tin nhắn · Theo dõi · Ghi chú.
- Right: **Pipeline & Follow-up** — stepper + next follow-up block (date, time, việc cần làm, người phụ trách, badge Quá hạn / Hôm nay / Còn n ngày, buttons Hoàn thành · Đổi lịch); **Thông tin nhanh** — Số lần trao đổi, Lần cuối, Follow-up tới; **Follow-up nhanh** — 2 giờ nữa · Ngày mai · 3 ngày nữa · 1 tuần nữa · Tùy chọn + "Việc cần làm" input.
- Timeline items: Tạo khách · Gọi không được / Nói chuyện được / Hẹn gọi lại / Từ chối / Số không hợp lệ (by channel icon) · Đặt lịch / Đổi lịch / Hoàn thành follow-up · Đổi bước · Cập nhật ghi chú. Each: time (user zone), employee name, type, details. Edited interactions show "đã sửa" → revisions dialog. Author/admin get "Sửa" on an interaction (opens the same sheet, prefilled).

### Today page
Queue from open follow-ups (+ appointments + unclaimed + stale as today): Quá hạn (red, oldest first) · Hôm nay (by time) in the user's zone; each row shows time, việc cần làm, người phụ trách. "Của tôi" = `assigned_to = me` (or owner = me when no follow-up).

### Quick actions on rows (list + Today)
Gọi (`tel:`) · Ghi (opens the log sheet in place) · Hẹn (popover with the 5 quick picks). No navigation needed.

## Not in scope
"Mức độ quan tâm" field from the mock-up (stage "Quan tâm cao" covers it); filter chips beyond the five listed; notifications/reminders by email; changing the AI assistant.

## Slices (each: tests → code → review → commit)
1. Migration 041 + matrix check on prod (owner applies or approves MCP apply).
2. Time zone: helpers, `getMe` zone, sidebar select.
3. db layer + follow-up status/Today logic on `crm_follow_ups`.
4. Log sheet redesign + parser (`summary`, `follow_up`, new outcomes; legacy date kept).
5. Detail page: follow-up block + quick follow-up + stats + notes inline/history + timeline.
6. Interaction edit + revisions dialog.
7. Today page + quick actions on rows.
