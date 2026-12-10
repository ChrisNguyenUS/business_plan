# Internal App Vietnamese UI — Wave 1 Plan

Spec: `docs/superpowers/specs/2026-12-10-internal-app-vietnamese-ui-design.md`. App: `apps/internal_app` only (+ `docs/i18n/internal-app-glossary.md`). No migration, no new dependency.

## Tasks

### T1 — i18n core `src/i18n/`
- `en.ts` (source, `as const`-free nested object of strings; functions allowed for plurals/params, e.g. `(n: number) => ...`), `vi.ts` typed `Dictionary = typeof en` shape (`satisfies` / explicit type so a missing key fails tsc).
- `lang.ts`: `type Lang = 'en'|'vi'`, `LANG_COOKIE = 'ia_lang'`, `parseLang(raw)` (default 'en').
- `server.ts` (server-only): `getLang()` reads cookie via `next/headers` (wrap in React `cache`), `getT()` returns dictionary.
- `client.tsx`: `I18nProvider({lang, children})`, `useT()`, `useLang()`.
- `format.ts`: `formatDate(iso, lang)` → `dd/MM/yyyy` (vi) / `MM/dd/yyyy` (en); also a short "4 Mar 1990" style used by AI cards → VI "4 thg 3, 1990". Find existing date display helpers (grep `Intl.DateTimeFormat`, `toLocaleDateString`) and route shell/AI ones through it; other screens move in later waves.
- Server action `setLanguage(lang)` in `src/actions/language.ts`: sets cookie (1 year, path /, sameSite lax, httpOnly false not needed → httpOnly true fine), `revalidatePath('/', 'layout')`.
- Tests: parseLang, getT fallback, formatDate both langs, vi has every key (runtime deep key compare as a backup to tsc).

### T2 — Glossary `docs/i18n/internal-app-glossary.md`
- Table EN → VI for all domain words used in the app (grep sidebar labels, page titles, statuses/stages from lib/eb3/stages, case statuses, lead statuses, task/note words). Keep official names untranslated (N-400, I-485, I-140, PERM, Priority date, Receipt #, A-Number, USCIS). Natural Vietnamese for office staff in Vietnam, no Sino-heavy jargon; mark open choices with "(?)" for owner review.

### T3 — Shell
- Mount `I18nProvider` in `(app)/layout.tsx` (lang from `getLang()`), set `<html lang>` in root layout from cookie.
- Translate: sidebar (sections, items, search button, AI button, user menu), mobile nav, page header bits shared by all pages, Cmd+K (`CommandMenu`: placeholders, groups, actions, empty states), side panel shell (`PeekHeader`, `PeekUnavailable`, Details/AI tabs, part-2 `AiChat`), login page.
- Language switch in the user menu (bottom of sidebar): "Tiếng Việt" / "English" with check mark; calls `setLanguage`, then `router.refresh()`.

### T4 — AI assistant + fill-from-note
- All strings in `src/components/ai/*`, `FillFromNote.tsx`, card field labels and titles (`lib/ai/fields.ts` labels → keys resolved in UI; server card objects keep `key`, UI looks up label by key with fallback to server label).
- Date reading by language: thread `lang` into `askAssistant` / `proposeClientFieldsFromNote` / record chat (server reads cookie via `getLang()`, not from the client). `parseDate(raw, { order: lang === 'vi' ? 'DMY' : 'MDY' })`; ambiguity flag + swap still shown. Prompt tells the model the staff language (reply language still follows the user's message).
- Tests: D/M vs M/D parsing, card labels in VI.

### T5 — Verify + ship prep
- `scripts/i18n-check.ts`: scans given folders for JSX text nodes / string props (placeholder, title, aria-label) containing ASCII letters not wrapped in `t`; prints file:line. Run on the wave-1 files; allow-list official names.
- Update tests that matched English text (keep EN default so most pass unchanged).
- `pnpm test`, `pnpm type-check`, `pnpm build`; lint stays at 77. ROADMAP line. One commit per task.
