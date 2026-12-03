# Internal App UI Refresh (Part 1 of 5) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Give `apps/internal_app` Twenty CRM's light, dense look (teal accent) on shadcn/ui: new tokens, a light collapsible sidebar, a page header, and Twenty-style tables on the four list pages, then bring every other page onto the same colours, buttons and icons.

**Architecture:** shadcn/ui (Radix, style `radix-nova`) components are copied into `src/components/ui/`. Theme tokens live in `src/app/globals.css` (`:root` variables mapped through Tailwind 4 `@theme inline`). A small set of our own primitives (`Chip`, `PageHeader`, `ViewBar`, `DataTable`, cells, `EmptyState`) sits on top. Pages stay server components; filters stay in the URL, and no data fetching, server action, RLS or proxy rule changes.

**Tech Stack:** Next.js 16.4.5 (App Router, `src/proxy.ts`), React 19.2.4, Tailwind CSS 4, shadcn CLI 4.24.0 (used once, through `npx`; not a dependency), radix-ui 1.8.1, class-variance-authority 0.7.1, cn 0.5.2, lucide-react 1.8.0, tw-animate-css 1.4.0, Jest 29 + Testing Library (jsdom).

**Spec:** `docs/superpowers/specs/2026-12-03-internal-app-ui-refresh-design.md`

**Proven on a scratch copy (2026-12-03):** every code block in Tasks 1–9 ran on a throwaway worktree of `main` at afe6fc67: `type-check` clean, Jest 302/302 (283 existing + 19 new), ESLint 84 problems (baseline 86, none in new files), `next build` green with all 27 routes, and the shell/table/dropdown/collapse/sign-out were checked in a browser on a fake-data page. Tasks 10–12 are sweeps and checks described as rules.

## Global Constraints

- Work only in `apps/internal_app/` (plus `docs/ROADMAP.md` in Task 12). No migrations, no changes to `src/actions/**`, `src/lib/**` logic, `src/proxy.ts`, RLS or API routes.
- Branch `feat/internal-app-ui-refresh` off `main`, in the root folder `/Users/anhnguyen/Obsidian/Business planning` (no worktree). One commit per task unless a task says otherwise.
- Accent is teal Manna only: `#006970` (primary, buttons, links) and `#3AAFB9` (brand: avatars, highlights). No Twenty blue, no gradients.
- Icons: Lucide only (`lucide-react`), stroke 1.6 for decorative icons. No Material Symbols after Task 11.
- Base text 13px (`text-sm` is redefined to 0.8125rem), 12px for secondary (`text-xs`). Table rows and nav items 28–32px.
- **Do not run `shadcn init`.** On this repo it overwrote `src/lib/utils.ts` (deleting `timeAgo`, `formatDate`…), swapped Inter for Geist and rewrote the root layout. Task 1 sets up by hand and only uses `shadcn add`.
- shadcn 4 components import `cn` from the npm package `cn` (shadcn's own, github.com/shadcn-ui/cn). Our components do the same: `import { cn } from 'cn'`. `src/lib/utils.ts` is not touched.
- `@/components/ui/table`, `dropdown-menu`, `sidebar`, `tooltip`, `checkbox`, `avatar`, `separator`, `sheet` carry `"use client"`; server pages may render them with serialisable props and server-rendered children (links, text). Never pass a function prop (an icon component) from a server component into a client component; `AppSidebar` imports its icons itself.
- Quality gates, run from the repo root, each on its own line (never chained with `&&`: a failing Jest run would skip tsc):
  - `pnpm --filter internal_app type-check` → no errors
  - `pnpm --filter internal_app test` → all pass
  - `cd apps/internal_app && npx eslint .` → at most 86 problems (the 2026-12-03 baseline), and `npx eslint <files you touched>` shows no problem that was not already in that file before your change
  - `pnpm --filter internal_app build` → green (Tasks 1, 4, 8, 11)
- Copy is English, as today. Do not translate labels.
- Known dead UI kept out of scope, do not "fix": `/clients/bulk-import` link (no page exists; keep the button as is). Exception: the Notifications "Mark all as read" button has no handler at all; Task 9 removes it rather than restyling a button that does nothing.

## Review Focus

1. **Staff must never see Jobs or the Admin group in the new sidebar.** The old layout filtered `/jobs` inline; the new `buildNav` must do the same and also hide Deletion requests. Pinned by `__tests__/components/layout/nav-config.test.ts` (Task 4).
2. **Nested routes light up their parent and look-alike paths do not** (`/cases/new` → Cases; `/casesX` → nothing). Pinned by the `isNavItemActive` table test (Task 4).
3. **A status value the code does not know** (an old row, a future DB value) must render as a gray chip with the raw text, not crash or show an empty chip. Pinned by the `CaseStatusChip` unknown-status test (Task 2).
4. **Searching must keep the other filters** (Leads: `status`, `hidden`), drop empty ones, and the clear link must only show while a search is active. Pinned by the `ViewBar` hidden-inputs and clear-link tests (Task 3).
5. **Long names and emails must not stretch the table**; cells truncate with `…` and keep the full text in `title`. Not unit-testable; checked by eye at 1024px in Task 12 with a client whose name or email is longer than 40 characters.

---

### Task 1: shadcn/ui foundation and Twenty tokens

**Files:**
- Create: `apps/internal_app/components.json`
- Create (by `shadcn add`): `apps/internal_app/src/components/ui/{button,table,dropdown-menu,input,checkbox,tooltip,separator,avatar,sidebar,sheet,skeleton}.tsx`, `apps/internal_app/src/hooks/use-mobile.ts`
- Modify: `apps/internal_app/package.json`, `pnpm-lock.yaml`
- Modify: `apps/internal_app/src/app/globals.css` (prepend tokens; body font)
- Modify: `apps/internal_app/src/app/layout.tsx` (wrap in `TooltipProvider`)

**Interfaces:**
- Produces: Tailwind colour utilities `bg-background text-foreground bg-primary text-primary bg-muted text-muted-foreground border-border bg-sidebar …` (shadcn names) and our own `text-fg text-fg-secondary text-fg-tertiary text-fg-light border-line border-line-light border-line-strong bg-canvas bg-surface-secondary bg-hover bg-brand bg-brand-soft bg-danger-soft shadow-menu`. Custom variants `data-open: data-closed: data-checked: data-unchecked: data-selected: data-disabled: data-active: data-horizontal: data-vertical:`. Components `Button` (variants `default outline secondary ghost destructive link`, sizes `default xs sm lg icon icon-xs icon-sm icon-lg`), `Table*`, `DropdownMenu*`, `Sidebar*`, `Tooltip*`, `TooltipProvider`.

- [ ] **Step 1: Create the branch**

```bash
cd "/Users/anhnguyen/Obsidian/Business planning"
git switch main
git pull --ff-only
git switch -c feat/internal-app-ui-refresh
```

- [ ] **Step 2: Write `apps/internal_app/components.json`**

```json
{
  "$schema": "https://ui.shadcn.com/schema.json",
  "style": "radix-nova",
  "rsc": true,
  "tsx": true,
  "tailwind": {
    "config": "",
    "css": "src/app/globals.css",
    "baseColor": "neutral",
    "cssVariables": true,
    "prefix": ""
  },
  "iconLibrary": "lucide",
  "rtl": false,
  "aliases": {
    "components": "@/components",
    "utils": "@/lib/utils",
    "ui": "@/components/ui",
    "lib": "@/lib",
    "hooks": "@/hooks"
  },
  "menuColor": "default",
  "menuAccent": "subtle",
  "registries": {}
}
```

- [ ] **Step 3: Add the runtime dependencies (exact versions)**

```bash
cd "/Users/anhnguyen/Obsidian/Business planning"
pnpm --filter internal_app add radix-ui@1.8.1 class-variance-authority@0.7.1 cn@0.5.2 lucide-react@1.8.0 tw-animate-css@1.4.0
```

Expected: `package.json` gains exactly these five entries under `dependencies`; nothing else changes.

- [ ] **Step 4: Copy in the shadcn components**

```bash
cd "/Users/anhnguyen/Obsidian/Business planning/apps/internal_app"
npx -y shadcn@4.24.0 add button table dropdown-menu input checkbox tooltip separator avatar sidebar -y </dev/null
git status --short .
```

Expected: new `src/components/ui/` (button, table, dropdown-menu, input, checkbox, tooltip, separator, avatar, sidebar, sheet, skeleton) and `src/hooks/use-mobile.ts`. `src/lib/utils.ts`, `src/app/globals.css` and `src/app/layout.tsx` must show **no** change; if any does, `git checkout -- <file>` it.

- [ ] **Step 5: Prepend the tokens to `src/app/globals.css`**

Replace the first line `@import "tailwindcss";` with this whole block (the rest of the file, from `@layer base {` down, stays):

```css
@import "tailwindcss";
@import "tw-animate-css";

/* data-* state variants used by the shadcn/ui radix-nova components.
   Copied from shadcn@4.24.0 dist/tailwind.css so the shadcn CLI package is
   not a runtime dependency. */
@custom-variant data-open {
  &:where([data-state="open"]),
  &:where([data-open]:not([data-open="false"])) {
    @slot;
  }
}
@custom-variant data-closed {
  &:where([data-state="closed"]),
  &:where([data-closed]:not([data-closed="false"])) {
    @slot;
  }
}
@custom-variant data-checked {
  &:where([data-state="checked"]),
  &:where([data-checked]:not([data-checked="false"])) {
    @slot;
  }
}
@custom-variant data-unchecked {
  &:where([data-state="unchecked"]),
  &:where([data-unchecked]:not([data-unchecked="false"])) {
    @slot;
  }
}
@custom-variant data-selected {
  &:where([data-selected="true"]) {
    @slot;
  }
}
@custom-variant data-disabled {
  &:where([data-disabled="true"]),
  &:where([data-disabled]:not([data-disabled="false"])) {
    @slot;
  }
}
@custom-variant data-active {
  &:where([data-state="active"]),
  &:where([data-active]:not([data-active="false"])) {
    @slot;
  }
}
@custom-variant data-horizontal {
  &:where([data-orientation="horizontal"]) {
    @slot;
  }
}
@custom-variant data-vertical {
  &:where([data-orientation="vertical"]) {
    @slot;
  }
}

/* Twenty-style tokens (twenty-ui ThemeLight), teal Manna accent.
   Spec: docs/superpowers/specs/2026-12-03-internal-app-ui-refresh-design.md §1.2 */
:root {
  --background: #ffffff;
  --foreground: #333333;
  --card: #ffffff;
  --card-foreground: #333333;
  --popover: #ffffff;
  --popover-foreground: #333333;
  --primary: #006970;
  --primary-foreground: #ffffff;
  --secondary: #f1f1f1;
  --secondary-foreground: #333333;
  --muted: #f1f1f1;
  --muted-foreground: #666666;
  --accent: rgb(0 0 0 / 0.04);
  --accent-foreground: #333333;
  --destructive: #d4544f;
  --border: #ebebeb;
  --input: #ebebeb;
  --ring: #3aafb9;
  --radius: 0.5rem;
  --sidebar: #f7f7f7;
  --sidebar-foreground: #666666;
  --sidebar-primary: #006970;
  --sidebar-primary-foreground: #ffffff;
  --sidebar-accent: rgb(0 0 0 / 0.04);
  --sidebar-accent-foreground: #333333;
  --sidebar-border: #ebebeb;
  --sidebar-ring: #3aafb9;

  --fg: #333333;
  --fg-secondary: #666666;
  --fg-tertiary: #999999;
  --fg-light: #b3b3b3;
  --line: #ebebeb;
  --line-light: #f1f1f1;
  --line-strong: #d6d6d6;
  --canvas: #f7f7f7;
  --surface-secondary: #fcfcfc;
  --hover: rgb(0 0 0 / 0.04);
  --brand: #3aafb9;
  --brand-soft: rgb(58 175 185 / 0.08);
  --danger-soft: #fbecec;
  --shadow-menu: 0 2px 4px rgb(0 0 0 / 0.04), 0 0 4px rgb(0 0 0 / 0.08);
}

@theme {
  /* Twenty's base text size is 13px; text-xs stays 12px. */
  --text-sm: 0.8125rem;
  --text-sm--line-height: 1.25rem;
}

@theme inline {
  --font-sans: var(--font-inter), system-ui, -apple-system, sans-serif;
  --color-background: var(--background);
  --color-foreground: var(--foreground);
  --color-card: var(--card);
  --color-card-foreground: var(--card-foreground);
  --color-popover: var(--popover);
  --color-popover-foreground: var(--popover-foreground);
  --color-primary: var(--primary);
  --color-primary-foreground: var(--primary-foreground);
  --color-secondary: var(--secondary);
  --color-secondary-foreground: var(--secondary-foreground);
  --color-muted: var(--muted);
  --color-muted-foreground: var(--muted-foreground);
  --color-accent: var(--accent);
  --color-accent-foreground: var(--accent-foreground);
  --color-destructive: var(--destructive);
  --color-border: var(--border);
  --color-input: var(--input);
  --color-ring: var(--ring);
  --color-sidebar: var(--sidebar);
  --color-sidebar-foreground: var(--sidebar-foreground);
  --color-sidebar-primary: var(--sidebar-primary);
  --color-sidebar-primary-foreground: var(--sidebar-primary-foreground);
  --color-sidebar-accent: var(--sidebar-accent);
  --color-sidebar-accent-foreground: var(--sidebar-accent-foreground);
  --color-sidebar-border: var(--sidebar-border);
  --color-sidebar-ring: var(--sidebar-ring);
  --color-fg: var(--fg);
  --color-fg-secondary: var(--fg-secondary);
  --color-fg-tertiary: var(--fg-tertiary);
  --color-fg-light: var(--fg-light);
  --color-line: var(--line);
  --color-line-light: var(--line-light);
  --color-line-strong: var(--line-strong);
  --color-canvas: var(--canvas);
  --color-surface-secondary: var(--surface-secondary);
  --color-hover: var(--hover);
  --color-brand: var(--brand);
  --color-brand-soft: var(--brand-soft);
  --color-danger-soft: var(--danger-soft);
  --shadow-menu: var(--shadow-menu);
  --radius-sm: calc(var(--radius) * 0.5);
  --radius-md: calc(var(--radius) * 0.75);
  --radius-lg: var(--radius);
  --radius-xl: calc(var(--radius) * 1.25);
}
```

Then, inside `@layer base { body { … } }`, replace

```css
    font-family: 'Inter', system-ui, -apple-system, sans-serif;
```

with

```css
    font-family: var(--font-sans);
```

(The literal `'Inter'` never matched the `next/font` family name, so the app was rendering in the system font; `--font-sans` points at `var(--font-inter)` from `next/font`.)

- [ ] **Step 6: Wrap the app in `TooltipProvider`** — `src/app/layout.tsx`

Add after `import './globals.css'`:

```tsx
import { TooltipProvider } from '@/components/ui/tooltip'
```

and replace `<body>{children}</body>` with:

```tsx
      <body>
        <TooltipProvider>{children}</TooltipProvider>
      </body>
```

Leave the Material Symbols `<link>` for now (Task 11 removes it).

- [ ] **Step 7: Run the gates**

```bash
cd "/Users/anhnguyen/Obsidian/Business planning"
pnpm --filter internal_app type-check
pnpm --filter internal_app test
cd apps/internal_app && npx eslint . | tail -1
cd "/Users/anhnguyen/Obsidian/Business planning" && pnpm --filter internal_app build
```

Expected: no type errors; 283 tests pass; `✖ 86 problems` or fewer; build lists the same 27 routes as before.

- [ ] **Step 8: Commit**

```bash
cd "/Users/anhnguyen/Obsidian/Business planning"
git add apps/internal_app/components.json apps/internal_app/package.json pnpm-lock.yaml apps/internal_app/src/components/ui apps/internal_app/src/hooks apps/internal_app/src/app/globals.css apps/internal_app/src/app/layout.tsx
git commit -m "chore(internal_app): add shadcn/ui and Twenty-style theme tokens

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 2: Chip and status colours

**Files:**
- Create: `apps/internal_app/src/lib/ui/chip-tones.ts`
- Create: `apps/internal_app/src/components/ui/chip.tsx`
- Create: `apps/internal_app/src/components/cases/CaseStatusChip.tsx`
- Modify: `apps/internal_app/src/types/index.ts` (replace `CASE_STATUS_COLORS`, add `CASE_STATUS_SOLID`, `CASE_STATUS_TITLES`)
- Modify: `apps/internal_app/src/components/cases/StatusDropdown.tsx:5,64-66`
- Modify: `apps/internal_app/__tests__/lib/case-status.test.ts`
- Test: `apps/internal_app/__tests__/components/ui/chip.test.tsx`

**Interfaces:**
- Consumes: Task 1 tokens (`bg-brand-soft`, `text-primary`, `bg-danger-soft`).
- Produces: `CHIP_TONES`, `type ChipTone = 'gray'|'teal'|'blue'|'sky'|'amber'|'red'|'green'|'purple'`; `Chip({ tone?: ChipTone; solid?: boolean; dot?: boolean } & span props)` rendering `data-slot="chip" data-tone={tone}`; `CASE_STATUS_COLORS: Record<CaseStatus, ChipTone>`; `CASE_STATUS_SOLID: ReadonlySet<CaseStatus>`; `CASE_STATUS_TITLES: Record<CaseStatus, string>` (sentence case); `CaseStatusChip({ status: string })` (default export).

- [ ] **Step 1: Write the failing tests**

`apps/internal_app/__tests__/components/ui/chip.test.tsx`:

```tsx
import { render, screen } from '@testing-library/react'
import { Chip } from '@/components/ui/chip'
import CaseStatusChip from '@/components/cases/CaseStatusChip'

describe('Chip', () => {
  it('renders its label with the chosen tone', () => {
    render(<Chip tone="amber">Pending</Chip>)
    expect(screen.getByText('Pending').closest('[data-slot="chip"]')).toHaveAttribute('data-tone', 'amber')
  })

  it('defaults to gray', () => {
    render(<Chip>Plain</Chip>)
    expect(screen.getByText('Plain').closest('[data-slot="chip"]')).toHaveAttribute('data-tone', 'gray')
  })
})

describe('CaseStatusChip', () => {
  it('shows the sentence-case title and tone of a known status', () => {
    render(<CaseStatusChip status="rfe_issued" />)
    expect(screen.getByText('RFE issued').closest('[data-slot="chip"]')).toHaveAttribute('data-tone', 'red')
  })

  it('shows an unknown status as raw gray text instead of crashing', () => {
    render(<CaseStatusChip status="on_hold" />)
    expect(screen.getByText('on_hold').closest('[data-slot="chip"]')).toHaveAttribute('data-tone', 'gray')
  })
})
```

In `apps/internal_app/__tests__/lib/case-status.test.ts`, change the import line to

```ts
import { CASE_STATUSES, CASE_STATUS_COLORS, CASE_STATUS_LABELS, CASE_STATUS_TITLES } from '@/types'
import { CHIP_TONES } from '@/lib/ui/chip-tones'
```

and replace the second test with

```ts
  it('has a label, a title and a chip tone for every status', () => {
    for (const s of CASE_STATUSES) {
      expect(CASE_STATUS_LABELS[s]).toBeTruthy()
      expect(CASE_STATUS_TITLES[s]).toBeTruthy()
      expect(CHIP_TONES).toContain(CASE_STATUS_COLORS[s])
    }
  })
```

- [ ] **Step 2: Run them to see them fail**

```bash
cd "/Users/anhnguyen/Obsidian/Business planning/apps/internal_app"
npx jest __tests__/components/ui/chip.test.tsx __tests__/lib/case-status.test.ts
```

Expected: FAIL — `Cannot find module '@/components/ui/chip'` and `@/lib/ui/chip-tones`.

- [ ] **Step 3: Write `src/lib/ui/chip-tones.ts`**

```ts
/**
 * The eight chip colours (Twenty tag palette, teal instead of Twenty blue).
 * Status maps (cases, jobs, leads) point at these names, never at raw classes.
 */
export const CHIP_TONES = ['gray', 'teal', 'blue', 'sky', 'amber', 'red', 'green', 'purple'] as const

export type ChipTone = (typeof CHIP_TONES)[number]
```

- [ ] **Step 4: Write `src/components/ui/chip.tsx`**

```tsx
import * as React from 'react'
import { cva } from 'class-variance-authority'
import { cn } from 'cn'
import type { ChipTone } from '@/lib/ui/chip-tones'

const chipVariants = cva(
  'inline-flex h-5 max-w-full items-center gap-1 rounded-sm px-1.5 text-xs font-medium whitespace-nowrap',
  {
    variants: {
      tone: {
        gray: 'bg-[#f1f1f1] text-[#666666]',
        teal: 'bg-brand-soft text-primary',
        blue: 'bg-[#e9eefd] text-[#2f4fc4]',
        sky: 'bg-[#e6f4fb] text-[#1f6f96]',
        amber: 'bg-[#fff4e0] text-[#9a5b00]',
        red: 'bg-danger-soft text-[#b83b37]',
        green: 'bg-[#e6f6ea] text-[#1f7a3a]',
        purple: 'bg-[#f1ebfd] text-[#6b3fc4]',
      },
      solid: { true: 'text-white', false: '' },
    },
    compoundVariants: [
      { tone: 'red', solid: true, className: 'bg-[#d4544f] text-white' },
      { tone: 'green', solid: true, className: 'bg-[#2f9e53] text-white' },
      { tone: 'teal', solid: true, className: 'bg-primary text-white' },
    ],
    defaultVariants: { tone: 'gray', solid: false },
  }
)

export interface ChipProps extends React.ComponentProps<'span'> {
  tone?: ChipTone
  /** Filled background, white text. Used for final states (approved, denied). */
  solid?: boolean
  /** Small round dot before the label, as on Twenty status chips. */
  dot?: boolean
}

export function Chip({ tone = 'gray', solid = false, dot = false, className, children, ...props }: ChipProps) {
  return (
    <span data-slot="chip" data-tone={tone} className={cn(chipVariants({ tone, solid }), className)} {...props}>
      {dot && <span aria-hidden className="size-1.5 shrink-0 rounded-full bg-current" />}
      <span className="truncate">{children}</span>
    </span>
  )
}
```

(Spec §1.3 said "built on shadcn `badge`"; the badge's shape fights Twenty's 20px square chip, so `Chip` is its own `cva` component and `badge` is not installed.)

- [ ] **Step 5: Replace the colour map in `src/types/index.ts`**

Add at the very top of the file:

```ts
import type { ChipTone } from '@/lib/ui/chip-tones'

```

Replace the whole `export const CASE_STATUS_COLORS: Record<CaseStatus, string> = { … }` block with:

```ts
// Chip colour per status (Twenty-style tag palette, see src/lib/ui/chip-tones.ts).
export const CASE_STATUS_COLORS: Record<CaseStatus, ChipTone> = {
  documents_pending: 'amber',
  ready_to_file: 'teal',
  submitted: 'blue',
  receipt_received: 'sky',
  in_progress: 'gray',
  rfe_issued: 'red',
  approved: 'green',
  denied: 'red',
}

// Final outcomes get a filled chip so they stand out in a long list.
export const CASE_STATUS_SOLID: ReadonlySet<CaseStatus> = new Set<CaseStatus>(['approved', 'denied'])

// Sentence-case names for chips and filters (CASE_STATUS_LABELS stays upper
// case for the places that already print it that way).
export const CASE_STATUS_TITLES: Record<CaseStatus, string> = {
  documents_pending: 'Documents pending',
  ready_to_file: 'Ready to file',
  submitted: 'Submitted',
  receipt_received: 'Receipt received',
  in_progress: 'In progress',
  rfe_issued: 'RFE issued',
  approved: 'Approved',
  denied: 'Denied',
}
```

`CASE_STATUS_LABELS` stays exactly as it is.

- [ ] **Step 6: Write `src/components/cases/CaseStatusChip.tsx`**

```tsx
import { Chip } from '@/components/ui/chip'
import { CASE_STATUS_COLORS, CASE_STATUS_SOLID, CASE_STATUS_TITLES, type CaseStatus } from '@/types'

/** Status chip for a case. Unknown values (old rows) show as a gray chip with the raw text. */
export default function CaseStatusChip({ status }: { status: string }) {
  const known = status in CASE_STATUS_COLORS ? (status as CaseStatus) : null
  return (
    <Chip tone={known ? CASE_STATUS_COLORS[known] : 'gray'} solid={known ? CASE_STATUS_SOLID.has(known) : false} dot={!known || !CASE_STATUS_SOLID.has(known)}>
      {known ? CASE_STATUS_TITLES[known] : status}
    </Chip>
  )
}
```

- [ ] **Step 7: Point `StatusDropdown` at the chip** — `src/components/cases/StatusDropdown.tsx`

Replace the import on line 5

```tsx
import { CASE_STATUSES, CASE_STATUS_LABELS, CASE_STATUS_COLORS, type CaseStatus } from '@/types'
```

with

```tsx
import { CASE_STATUSES, CASE_STATUS_LABELS, type CaseStatus } from '@/types'
import CaseStatusChip from '@/components/cases/CaseStatusChip'
```

and replace (lines 64–66)

```tsx
              <span className={`inline-block px-2 py-0.5 rounded text-[10px] font-bold ${CASE_STATUS_COLORS[s]}`}>
                {CASE_STATUS_LABELS[s]}
              </span>
```

with

```tsx
              <CaseStatusChip status={s} />
```

`CASE_STATUS_COLORS` now holds tone names, so any leftover use as a class string would silently print "amber" as a class: `grep -rn "CASE_STATUS_COLORS" src` must list only `types/index.ts`, `CaseStatusChip.tsx`, and (until Task 5) `app/(app)/cases/page.tsx`. That page still interpolates it as a class in this commit; harmless (an unknown class) and replaced in Task 5.

- [ ] **Step 8: Run the tests**

```bash
cd "/Users/anhnguyen/Obsidian/Business planning/apps/internal_app"
npx jest __tests__/components/ui/chip.test.tsx __tests__/lib/case-status.test.ts
cd "/Users/anhnguyen/Obsidian/Business planning"
pnpm --filter internal_app type-check
pnpm --filter internal_app test
```

Expected: the 4 chip tests and both case-status tests PASS; full suite green; no type errors.

- [ ] **Step 9: Commit**

```bash
cd "/Users/anhnguyen/Obsidian/Business planning"
git add apps/internal_app/src/lib/ui apps/internal_app/src/components/ui/chip.tsx apps/internal_app/src/components/cases apps/internal_app/src/types/index.ts apps/internal_app/__tests__
git commit -m "feat(internal_app): Chip with Twenty tag palette; case statuses map to tones

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 3: List-page primitives (PageHeader, ViewBar, DataTable, cells, EmptyState)

**Files:**
- Create: `apps/internal_app/src/components/layout/PageHeader.tsx`
- Create: `apps/internal_app/src/components/ui/link-menu.tsx`
- Create: `apps/internal_app/src/components/ui/view-bar.tsx`
- Create: `apps/internal_app/src/components/ui/data-table.tsx`
- Create: `apps/internal_app/src/components/ui/cells.tsx`
- Create: `apps/internal_app/src/components/ui/empty-state.tsx`
- Test: `apps/internal_app/__tests__/components/ui/list-primitives.test.tsx`

**Interfaces:**
- Consumes: Task 1 `Button`, `Table*`, `DropdownMenu*`; `timeAgo` from `@/lib/utils`.
- Produces:
  - `PageHeader({ icon: LucideIcon; title: string; breadcrumb?: { label: string; href: string }[]; actions?: ReactNode; flush?: boolean })` — full-bleed header that cancels the layout's `p-6` with `-mx-6 -mt-6`; `flush` = no bottom margin (list pages).
  - `type LinkOption = { label: string; href: string; active: boolean; count?: number }`, `type LinkOptionGroup = { label?: string; options: LinkOption[] }`, `LinkMenuItems({ groups })`.
  - `ViewBar({ views: LinkOption[]; count: number; search?: { name; placeholder; defaultValue?; keep?: Record<string, string | undefined>; clearHref? }; filters?: LinkOptionGroup[] })`. The Filter badge counts groups whose active option is not the first ("All") option.
  - `type DataColumn = { key: string; label: string; icon: LucideIcon; className?: string }`, `DataTable({ columns; children; footer? })`, `DataRow`, `DataCell` (props of shadcn `TableRow` / `TableCell`).
  - `NameCell({ href; name; initials; sub? })`, `DateCell({ value: string | null | undefined })`, `MutedText({ children })`.
  - `EmptyState({ icon: LucideIcon; title: string; action?: { label: string; href: string } })`.
  - List-page layout contract: `<PageHeader flush …/>` followed by `<div className="-mx-6 -mb-6"> <ViewBar/> {table or EmptyState} </div>`.

- [ ] **Step 1: Write the failing tests** — `__tests__/components/ui/list-primitives.test.tsx`

```tsx
import { render, screen } from '@testing-library/react'
import { User } from 'lucide-react'
import { ViewBar } from '@/components/ui/view-bar'
import { DataCell, DataRow, DataTable } from '@/components/ui/data-table'
import { DateCell, NameCell } from '@/components/ui/cells'

describe('ViewBar', () => {
  const views = [
    { label: 'All Cases', href: '/cases', active: false },
    { label: 'Submitted', href: '/cases?status=submitted', active: true },
  ]

  it('shows the active view and the row count on the trigger', () => {
    render(<ViewBar views={views} count={7} />)
    expect(screen.getByRole('button', { name: /Submitted/ })).toHaveTextContent('· 7')
  })

  it('falls back to the first view when none is active', () => {
    render(<ViewBar views={views.map((v) => ({ ...v, active: false }))} count={0} />)
    expect(screen.getByRole('button', { name: /All Cases/ })).toBeInTheDocument()
  })

  it('keeps other filters as hidden inputs and skips empty ones', () => {
    const { container } = render(
      <ViewBar
        views={views}
        count={1}
        search={{ name: 'q', placeholder: 'Search', defaultValue: 'nguyen', keep: { status: 'hot', hidden: undefined }, clearHref: '/leads?status=hot' }}
      />
    )
    const hidden = Array.from(container.querySelectorAll('input[type="hidden"]')).map((i) => [
      i.getAttribute('name'),
      i.getAttribute('value'),
    ])
    expect(hidden).toEqual([['status', 'hot']])
    expect(screen.getByRole('textbox', { name: 'Search' })).toHaveValue('nguyen')
    expect(screen.getByRole('link', { name: 'Clear search' })).toHaveAttribute('href', '/leads?status=hot')
  })

  it('hides the clear link when no search is active', () => {
    render(<ViewBar views={views} count={1} search={{ name: 'q', placeholder: 'Search', clearHref: '/clients' }} />)
    expect(screen.queryByRole('link', { name: 'Clear search' })).toBeNull()
  })
})

describe('DataTable', () => {
  it('renders column headers, rows and the footer', () => {
    render(
      <DataTable columns={[{ key: 'client', label: 'Client', icon: User }]} footer="1 client">
        <DataRow>
          <DataCell>
            <NameCell href="/clients/1" initials="AN" name="Nguyen, An" sub="A# 1" />
          </DataCell>
        </DataRow>
      </DataTable>
    )
    expect(screen.getByRole('columnheader', { name: 'Client' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /Nguyen, An/ })).toHaveAttribute('href', '/clients/1')
    expect(screen.getByText('1 client')).toBeInTheDocument()
  })
})

describe('DateCell', () => {
  it('shows a dash when there is no date', () => {
    render(<DateCell value={null} />)
    expect(screen.getByText('—')).toBeInTheDocument()
  })
})
```

- [ ] **Step 2: Run to see it fail**

```bash
cd "/Users/anhnguyen/Obsidian/Business planning/apps/internal_app"
npx jest __tests__/components/ui/list-primitives.test.tsx
```

Expected: FAIL — `Cannot find module '@/components/ui/view-bar'`.

- [ ] **Step 3: Write `src/components/layout/PageHeader.tsx`**

```tsx
import Link from 'next/link'
import { Fragment } from 'react'
import type { LucideIcon } from 'lucide-react'
import { ChevronRight } from 'lucide-react'
import { cn } from 'cn'

export interface Crumb {
  label: string
  href: string
}

/**
 * Top bar of a page, Twenty style: icon + title (or breadcrumb) on the left,
 * page actions on the right.
 *
 * The app layout pads page content with p-6; the header cancels that padding
 * (-mx-6 -mt-6) so it runs edge to edge. `flush` drops the bottom margin for
 * list pages, whose ViewBar sits directly under the header.
 */
export function PageHeader({
  icon: Icon,
  title,
  breadcrumb = [],
  actions,
  flush = false,
}: {
  icon: LucideIcon
  title: string
  breadcrumb?: Crumb[]
  actions?: React.ReactNode
  flush?: boolean
}) {
  return (
    <header
      className={cn(
        '-mx-6 -mt-6 flex h-11 items-center justify-between gap-4 border-b border-line px-4',
        flush ? 'mb-0' : 'mb-6'
      )}
    >
      <nav aria-label="Breadcrumb" className="flex min-w-0 items-center gap-1.5 text-sm">
        <Icon className="size-4 shrink-0 text-fg-tertiary" strokeWidth={1.6} aria-hidden />
        {breadcrumb.map((crumb) => (
          <Fragment key={crumb.href}>
            <Link href={crumb.href} className="shrink-0 text-fg-tertiary hover:text-fg">
              {crumb.label}
            </Link>
            <ChevronRight className="size-3.5 shrink-0 text-fg-light" aria-hidden />
          </Fragment>
        ))}
        <h1 className="truncate font-medium text-fg">{title}</h1>
      </nav>
      {actions && <div className="flex shrink-0 items-center gap-2">{actions}</div>}
    </header>
  )
}
```

- [ ] **Step 4: Write `src/components/ui/link-menu.tsx`**

```tsx
import Link from 'next/link'
import { Check } from 'lucide-react'
import {
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
} from '@/components/ui/dropdown-menu'

/** One choice in a URL-driven menu: picking it navigates to `href`. */
export interface LinkOption {
  label: string
  href: string
  active: boolean
  count?: number
}

export interface LinkOptionGroup {
  label?: string
  options: LinkOption[]
}

/**
 * Menu items for URL filters. The URL stays the single source of truth: each
 * item is a plain link, so the server page re-reads searchParams as before.
 */
export function LinkMenuItems({ groups }: { groups: LinkOptionGroup[] }) {
  return groups.map((group, index) => (
    <DropdownMenuGroup key={group.label ?? index}>
      {index > 0 && <DropdownMenuSeparator />}
      {group.label && <DropdownMenuLabel>{group.label}</DropdownMenuLabel>}
      {group.options.map((option) => (
        <DropdownMenuItem key={option.href + option.label} asChild>
          <Link href={option.href} aria-current={option.active ? 'page' : undefined}>
            <Check className={option.active ? 'text-primary' : 'invisible'} aria-hidden />
            <span className="flex-1">{option.label}</span>
            {option.count !== undefined && (
              <span className="text-xs text-fg-tertiary tabular-nums">{option.count}</span>
            )}
          </Link>
        </DropdownMenuItem>
      ))}
    </DropdownMenuGroup>
  ))
}
```

- [ ] **Step 5: Write `src/components/ui/view-bar.tsx`**

```tsx
import Link from 'next/link'
import { ChevronDown, ListFilter, Rows3, Search, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { LinkMenuItems, type LinkOption, type LinkOptionGroup } from '@/components/ui/link-menu'

export interface ViewBarSearch {
  /** Query parameter name, e.g. "q". */
  name: string
  placeholder: string
  defaultValue?: string
  /** Other params to keep when the search form is submitted. */
  keep?: Record<string, string | undefined>
  /** Link that clears the search; shown only while a search is active. */
  clearHref?: string
}

/**
 * The bar under a list page's header (Twenty "All Companies · 9 ▾  Filter").
 * Left: quick views; right: optional search and filter menu.
 * Every control is a link or a GET form, so filters live in the URL.
 */
export function ViewBar({
  views,
  count,
  search,
  filters,
}: {
  views: LinkOption[]
  count: number
  search?: ViewBarSearch
  filters?: LinkOptionGroup[]
}) {
  const current = views.find((view) => view.active) ?? views[0]
  const activeFilters = (filters ?? []).filter((group) =>
    group.options.some((option, index) => option.active && index > 0)
  ).length

  return (
    <div className="flex h-10 items-center justify-between gap-3 border-b border-line px-3">
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="ghost" size="sm" className="text-fg-secondary">
            <Rows3 aria-hidden />
            <span className="text-fg">{current?.label}</span>
            <span className="text-fg-tertiary">· {count}</span>
            <ChevronDown aria-hidden />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start" className="min-w-52">
          <LinkMenuItems groups={[{ options: views }]} />
        </DropdownMenuContent>
      </DropdownMenu>

      <div className="flex items-center gap-1">
        {search && (
          <form method="GET" className="relative" role="search">
            {Object.entries(search.keep ?? {}).map(([key, value]) =>
              value ? <input key={key} type="hidden" name={key} value={value} /> : null
            )}
            <Search
              className="pointer-events-none absolute top-1/2 left-2 size-3.5 -translate-y-1/2 text-fg-tertiary"
              aria-hidden
            />
            <input
              name={search.name}
              defaultValue={search.defaultValue ?? ''}
              placeholder={search.placeholder}
              aria-label={search.placeholder}
              autoComplete="off"
              className="h-7 w-64 rounded-md border border-transparent bg-transparent pr-7 pl-7 text-sm text-fg outline-none placeholder:text-fg-tertiary hover:bg-hover focus:border-line-strong focus:bg-background"
            />
            {search.defaultValue && search.clearHref && (
              <Link
                href={search.clearHref}
                aria-label="Clear search"
                className="absolute top-1/2 right-2 -translate-y-1/2 text-fg-tertiary hover:text-fg"
              >
                <X className="size-3.5" aria-hidden />
              </Link>
            )}
          </form>
        )}
        {filters && filters.length > 0 && (
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="ghost" size="sm" className="text-fg-secondary">
                <ListFilter aria-hidden />
                Filter
                {activeFilters > 0 && (
                  <span className="rounded-sm bg-brand-soft px-1 text-xs text-primary">{activeFilters}</span>
                )}
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="min-w-52">
              <LinkMenuItems groups={filters} />
            </DropdownMenuContent>
          </DropdownMenu>
        )}
      </div>
    </div>
  )
}
```

- [ ] **Step 6: Write `src/components/ui/data-table.tsx`**

```tsx
import type { LucideIcon } from 'lucide-react'
import { cn } from 'cn'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'

export interface DataColumn {
  key: string
  label: string
  icon: LucideIcon
  /** Extra classes for the header cell, e.g. a fixed width. */
  className?: string
}

/**
 * Display-only table in Twenty style: 32px rows, icon + label headers, thin
 * column rules. Each page renders its own rows with DataRow / DataCell.
 * Sorting, selection and inline edit are Part 3 of the redesign.
 */
export function DataTable({
  columns,
  children,
  footer,
}: {
  columns: DataColumn[]
  children: React.ReactNode
  footer?: React.ReactNode
}) {
  return (
    <div>
      <Table className="border-separate border-spacing-0">
        <TableHeader className="[&_tr]:border-0">
          <TableRow className="hover:bg-transparent">
            {columns.map(({ key, label, icon: Icon, className }) => (
              <TableHead
                key={key}
                className={cn(
                  'h-8 border-r border-b border-line-light px-2 text-sm font-normal text-fg-secondary last:border-r-0',
                  className
                )}
              >
                <span className="flex items-center gap-1.5">
                  <Icon className="size-3.5 text-fg-tertiary" strokeWidth={1.6} aria-hidden />
                  {label}
                </span>
              </TableHead>
            ))}
          </TableRow>
        </TableHeader>
        <TableBody>{children}</TableBody>
      </Table>
      {footer && <div className="flex h-8 items-center px-3 text-xs text-fg-tertiary">{footer}</div>}
    </div>
  )
}

export function DataRow({ className, ...props }: React.ComponentProps<typeof TableRow>) {
  return <TableRow className={cn('border-0 hover:bg-hover', className)} {...props} />
}

export function DataCell({ className, ...props }: React.ComponentProps<typeof TableCell>) {
  return (
    <TableCell
      className={cn(
        'h-8 max-w-72 truncate border-r border-b border-line-light px-2 py-0 text-sm text-fg last:border-r-0',
        className
      )}
      {...props}
    />
  )
}
```

- [ ] **Step 7: Write `src/components/ui/cells.tsx`**

```tsx
import Link from 'next/link'
import { timeAgo } from '@/lib/utils'

/** First column: initials avatar + name, linking to the record. */
export function NameCell({
  href,
  name,
  initials,
  sub,
}: {
  href: string
  name: string
  initials: string
  sub?: string
}) {
  return (
    <Link href={href} className="group/name flex min-w-0 items-center gap-2" title={sub ? `${name} · ${sub}` : name}>
      <span
        aria-hidden
        className="flex size-5 shrink-0 items-center justify-center rounded-sm bg-brand text-[10px] font-semibold text-white"
      >
        {initials || '?'}
      </span>
      <span className="truncate font-medium text-fg group-hover/name:underline">{name}</span>
      {sub && <span className="truncate text-xs text-fg-tertiary">{sub}</span>}
    </Link>
  )
}

/** "3d ago" in muted text; an em dash when there is no date. */
export function DateCell({ value }: { value: string | null | undefined }) {
  if (!value) return <MutedText>—</MutedText>
  return (
    <time dateTime={value} title={new Date(value).toLocaleString('en-US')} className="text-fg-tertiary">
      {timeAgo(value)}
    </time>
  )
}

export function MutedText({ children }: { children: React.ReactNode }) {
  return <span className="text-fg-tertiary">{children}</span>
}
```

(Spec §3.1 listed a `ChipCell`; pages render `<Chip>` inside `DataCell` directly, so it is not added.)

- [ ] **Step 8: Write `src/components/ui/empty-state.tsx`**

```tsx
import Link from 'next/link'
import type { LucideIcon } from 'lucide-react'
import { Button } from '@/components/ui/button'

export function EmptyState({
  icon: Icon,
  title,
  action,
}: {
  icon: LucideIcon
  title: string
  action?: { label: string; href: string }
}) {
  return (
    <div className="flex flex-col items-center justify-center gap-3 px-6 py-20 text-center">
      <Icon className="size-8 text-fg-light" strokeWidth={1.6} aria-hidden />
      <p className="text-sm text-fg-secondary">{title}</p>
      {action && (
        <Button asChild variant="outline" size="sm">
          <Link href={action.href}>{action.label}</Link>
        </Button>
      )}
    </div>
  )
}
```

- [ ] **Step 9: Run the tests and gates**

```bash
cd "/Users/anhnguyen/Obsidian/Business planning/apps/internal_app"
npx jest __tests__/components/ui/list-primitives.test.tsx
npx eslint src/components/ui src/components/layout/PageHeader.tsx
cd "/Users/anhnguyen/Obsidian/Business planning"
pnpm --filter internal_app type-check
pnpm --filter internal_app test
```

Expected: 6 tests PASS; ESLint prints nothing for these files; full suite green.

- [ ] **Step 10: Commit**

```bash
cd "/Users/anhnguyen/Obsidian/Business planning"
git add apps/internal_app/src/components/layout/PageHeader.tsx apps/internal_app/src/components/ui apps/internal_app/__tests__/components/ui/list-primitives.test.tsx
git commit -m "feat(internal_app): PageHeader, ViewBar, DataTable, cells and EmptyState

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 4: Light sidebar app shell

**Files:**
- Create: `apps/internal_app/src/components/layout/nav-config.ts`
- Create: `apps/internal_app/src/components/layout/AppSidebar.tsx`
- Modify (rewrite): `apps/internal_app/src/components/layout/SearchBar.tsx`
- Modify (rewrite): `apps/internal_app/src/app/(app)/layout.tsx`
- Delete: `apps/internal_app/src/components/layout/PageTitle.tsx`
- Test: `apps/internal_app/__tests__/components/layout/nav-config.test.ts`

**Interfaces:**
- Consumes: Task 1 `Sidebar*`, `DropdownMenu*`; `getPendingDeletionCount` (unchanged).
- Produces: `buildNav({ isAdmin: boolean; pendingDeletions: number }): NavGroup[]`, `isNavItemActive(pathname: string, href: string): boolean`, `type NavItem = { href; label; icon: LucideIcon; badge?: number }`, `type NavGroup = { label: string | null; items: NavItem[] }`; `AppSidebar({ displayName; initials; isAdmin; pendingDeletions })` (default export, client). Layout content area is `<div className="flex-1 overflow-auto p-6">` — every page now sits inside `p-6` (that is what `PageHeader`'s `-mx-6 -mt-6` cancels).

- [ ] **Step 1: Write the failing test** — `__tests__/components/layout/nav-config.test.ts`

```ts
import { buildNav, isNavItemActive } from '@/components/layout/nav-config'

const hrefs = (groups: ReturnType<typeof buildNav>) => groups.flatMap((g) => g.items.map((i) => i.href))

describe('buildNav', () => {
  it('hides Jobs and the Admin group from staff', () => {
    const nav = buildNav({ isAdmin: false, pendingDeletions: 5 })
    expect(hrefs(nav)).not.toContain('/jobs')
    expect(hrefs(nav)).not.toContain('/deletion-requests')
    expect(nav.map((g) => g.label)).not.toContain('Admin')
  })

  it('shows every entry to admins, in menu order', () => {
    expect(hrefs(buildNav({ isAdmin: true, pendingDeletions: 0 }))).toEqual([
      '/dashboard',
      '/notifications',
      '/cases',
      '/clients',
      '/jobs',
      '/leads',
      '/consultations',
      '/pdf-generator',
      '/tracker',
      '/deletion-requests',
    ])
  })

  it('puts the pending count on Deletion requests only when there is one', () => {
    const find = (n: number) =>
      buildNav({ isAdmin: true, pendingDeletions: n })
        .flatMap((g) => g.items)
        .find((i) => i.href === '/deletion-requests')
    expect(find(3)?.badge).toBe(3)
    expect(find(0)?.badge).toBeUndefined()
  })
})

describe('isNavItemActive', () => {
  it.each([
    ['/cases', '/cases', true],
    ['/cases/123', '/cases', true],
    ['/cases/new', '/cases', true],
    ['/casesX', '/cases', false],
    ['/clients', '/cases', false],
    ['/', '/dashboard', false],
  ])('%s against %s → %s', (pathname, href, expected) => {
    expect(isNavItemActive(pathname, href)).toBe(expected)
  })
})
```

- [ ] **Step 2: Run to see it fail**

```bash
cd "/Users/anhnguyen/Obsidian/Business planning/apps/internal_app"
npx jest __tests__/components/layout/nav-config.test.ts
```

Expected: FAIL — `Cannot find module '@/components/layout/nav-config'`.

- [ ] **Step 3: Write `src/components/layout/nav-config.ts`**

```ts
import type { LucideIcon } from 'lucide-react'
import {
  Bell,
  BriefcaseBusiness,
  FileText,
  FolderOpen,
  Headset,
  LayoutDashboard,
  ScanSearch,
  Trash2,
  TrendingUp,
  Users,
} from 'lucide-react'

export interface NavItem {
  href: string
  label: string
  icon: LucideIcon
  badge?: number
}

export interface NavGroup {
  /** null = top items with no heading (Dashboard, Notifications). */
  label: string | null
  items: NavItem[]
}

interface NavItemDef extends NavItem {
  adminOnly?: boolean
}

interface NavGroupDef {
  label: string | null
  adminOnly?: boolean
  items: NavItemDef[]
}

// Staff never see Jobs (rule of 2026-04-16, enforced again in proxy.ts and RLS)
// nor the Admin group; this list only decides what the menu shows.
const NAV: NavGroupDef[] = [
  {
    label: null,
    items: [
      { href: '/dashboard', label: 'Dashboard', icon: LayoutDashboard },
      { href: '/notifications', label: 'Notifications', icon: Bell },
    ],
  },
  {
    label: 'Records',
    items: [
      { href: '/cases', label: 'Cases', icon: FolderOpen },
      { href: '/clients', label: 'Clients', icon: Users },
      { href: '/jobs', label: 'Jobs', icon: BriefcaseBusiness, adminOnly: true },
    ],
  },
  {
    label: 'Sales',
    items: [
      { href: '/leads', label: 'Leads', icon: TrendingUp },
      { href: '/consultations', label: 'Consultations', icon: Headset },
    ],
  },
  {
    label: 'Tools',
    items: [
      { href: '/pdf-generator', label: 'PDF Generator', icon: FileText },
      { href: '/tracker', label: 'USCIS Tracker', icon: ScanSearch },
    ],
  },
  {
    label: 'Admin',
    adminOnly: true,
    items: [{ href: '/deletion-requests', label: 'Deletion requests', icon: Trash2 }],
  },
]

/** The menu for one viewer: admin-only entries removed, badge counts attached. */
export function buildNav({
  isAdmin,
  pendingDeletions,
}: {
  isAdmin: boolean
  pendingDeletions: number
}): NavGroup[] {
  return NAV.filter((group) => isAdmin || !group.adminOnly)
    .map((group) => ({
      label: group.label,
      items: group.items
        .filter((item) => isAdmin || !item.adminOnly)
        .map((item): NavItem => {
          const entry: NavItem = { href: item.href, label: item.label, icon: item.icon }
          return item.href === '/deletion-requests' && pendingDeletions > 0
            ? { ...entry, badge: pendingDeletions }
            : entry
        }),
    }))
    .filter((group) => group.items.length > 0)
}

/** "/cases/123" lights up Cases; "/casesX" does not. */
export function isNavItemActive(pathname: string, href: string): boolean {
  return pathname === href || pathname.startsWith(`${href}/`)
}
```

- [ ] **Step 4: Run the test to see it pass**

```bash
cd "/Users/anhnguyen/Obsidian/Business planning/apps/internal_app"
npx jest __tests__/components/layout/nav-config.test.ts
```

Expected: 9 tests PASS.

- [ ] **Step 5: Rewrite `src/components/layout/SearchBar.tsx`**

(Same behaviour: Enter → `/clients?q=…`, Escape clears. The placeholder now says "Search clients…" because that is all it ever searched. Spec §2.2 drew a 🔍 icon that opens the search; the plan shows the input itself in the sidebar header instead, which is one click less, and hides it when the sidebar is collapsed. Part 5 replaces it with Cmd+K.)

```tsx
'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { Search } from 'lucide-react'

/** Sidebar search: Enter opens the Clients list filtered by the query. */
export default function SearchBar() {
  const [query, setQuery] = useState('')
  const router = useRouter()

  function handleKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === 'Enter') {
      const q = query.trim()
      if (q) {
        router.push(`/clients?q=${encodeURIComponent(q)}`)
        setQuery('')
      }
    }
    if (e.key === 'Escape') {
      setQuery('')
      ;(e.target as HTMLInputElement).blur()
    }
  }

  return (
    <div className="relative">
      <Search
        className="pointer-events-none absolute top-1/2 left-2 size-3.5 -translate-y-1/2 text-fg-tertiary"
        aria-hidden
      />
      <input
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        onKeyDown={handleKeyDown}
        placeholder="Search clients…"
        aria-label="Search clients"
        className="h-7 w-full rounded-md border border-transparent bg-transparent pr-2 pl-7 text-sm text-fg outline-none placeholder:text-fg-tertiary hover:bg-sidebar-accent focus:border-line-strong focus:bg-background"
        autoComplete="off"
      />
    </div>
  )
}
```

- [ ] **Step 6: Write `src/components/layout/AppSidebar.tsx`**

```tsx
'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { useState } from 'react'
import { ChevronDown, ChevronsUpDown, LogOut } from 'lucide-react'
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuBadge,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarTrigger,
} from '@/components/ui/sidebar'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import SearchBar from '@/components/layout/SearchBar'
import { buildNav, isNavItemActive, type NavGroup } from '@/components/layout/nav-config'

export interface AppSidebarProps {
  displayName: string
  initials: string
  isAdmin: boolean
  pendingDeletions: number
}

export default function AppSidebar({ displayName, initials, isAdmin, pendingDeletions }: AppSidebarProps) {
  const pathname = usePathname()
  const groups = buildNav({ isAdmin, pendingDeletions })

  return (
    <Sidebar variant="inset" collapsible="icon">
      <SidebarHeader className="gap-1">
        <div className="flex h-8 items-center gap-2 px-1">
          <span
            aria-hidden
            className="flex size-5 shrink-0 items-center justify-center rounded-sm bg-brand text-xs font-bold text-white"
          >
            M
          </span>
          <span className="truncate text-sm font-medium text-fg group-data-[collapsible=icon]:hidden">
            Manna One
          </span>
          <SidebarTrigger className="ml-auto text-fg-tertiary group-data-[collapsible=icon]:hidden" />
        </div>
        <div className="group-data-[collapsible=icon]:hidden">
          <SearchBar />
        </div>
        <SidebarTrigger className="hidden text-fg-tertiary group-data-[collapsible=icon]:flex" />
      </SidebarHeader>

      <SidebarContent>
        {groups.map((group) => (
          <NavSection key={group.label ?? 'top'} group={group} pathname={pathname} />
        ))}
      </SidebarContent>

      <SidebarFooter>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <SidebarMenuButton className="h-9">
              <span
                aria-hidden
                className="flex size-5 shrink-0 items-center justify-center rounded-full bg-brand text-[10px] font-semibold text-white"
              >
                {initials}
              </span>
              <span className="flex-1 truncate text-fg">{displayName}</span>
              <span className="text-xs text-fg-tertiary">{isAdmin ? 'Admin' : 'Staff'}</span>
              <ChevronsUpDown className="text-fg-tertiary" aria-hidden />
            </SidebarMenuButton>
          </DropdownMenuTrigger>
          <DropdownMenuContent side="top" align="start" className="w-(--radix-dropdown-menu-trigger-width)">
            <DropdownMenuLabel className="truncate">{displayName}</DropdownMenuLabel>
            <DropdownMenuSeparator />
            {/* Same POST as before; the item renders the form's submit button. */}
            <form action="/api/auth/signout" method="POST">
              <DropdownMenuItem asChild>
                <button type="submit" className="w-full">
                  <LogOut aria-hidden />
                  Sign out
                </button>
              </DropdownMenuItem>
            </form>
          </DropdownMenuContent>
        </DropdownMenu>
      </SidebarFooter>
    </Sidebar>
  )
}

function NavSection({ group, pathname }: { group: NavGroup; pathname: string }) {
  const [open, setOpen] = useState(true)

  return (
    <SidebarGroup className="py-1">
      {group.label && (
        <SidebarGroupLabel asChild>
          <button
            type="button"
            onClick={() => setOpen((value) => !value)}
            aria-expanded={open}
            className="group/label w-full text-xs text-fg-tertiary hover:bg-sidebar-accent hover:text-fg-secondary"
          >
            {group.label}
            <ChevronDown
              aria-hidden
              className={`ml-auto size-3 opacity-0 transition-transform group-hover/label:opacity-100 ${open ? '' : '-rotate-90'}`}
            />
          </button>
        </SidebarGroupLabel>
      )}
      {open && (
        <SidebarGroupContent>
          <SidebarMenu className="gap-0.5">
            {group.items.map((item) => (
              <SidebarMenuItem key={item.href}>
                <SidebarMenuButton
                  asChild
                  size="sm"
                  isActive={isNavItemActive(pathname, item.href)}
                  tooltip={item.label}
                  className="text-fg-secondary data-active:text-fg"
                >
                  <Link href={item.href}>
                    <item.icon strokeWidth={1.6} aria-hidden />
                    <span>{item.label}</span>
                  </Link>
                </SidebarMenuButton>
                {item.badge ? (
                  <SidebarMenuBadge className="rounded-sm bg-danger-soft text-[#b83b37]">{item.badge}</SidebarMenuBadge>
                ) : null}
              </SidebarMenuItem>
            ))}
          </SidebarMenu>
        </SidebarGroupContent>
      )}
    </SidebarGroup>
  )
}
```

- [ ] **Step 7: Rewrite `src/app/(app)/layout.tsx`**

The auth, profile, client-block and pending-count code is unchanged; only the markup and imports change.

```tsx
import { createClient } from '@/lib/supabase/server'
import { redirect } from 'next/navigation'
import { cookies } from 'next/headers'
import { SidebarInset, SidebarProvider } from '@/components/ui/sidebar'
import AppSidebar from '@/components/layout/AppSidebar'
import { getPendingDeletionCount } from '@/actions/deletion-requests'

export default async function AppLayout({
  children,
}: {
  children: React.ReactNode
}) {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()

  if (!user) redirect('/login')

  // Fetch user profile to determine role
  const { data: profile } = await supabase
    .from('profiles')
    .select('full_name, role')
    .eq('id', user.id)
    .single()

  // Defense-in-depth: block client accounts that slipped past the proxy (src/proxy.ts)
  if (!profile || profile.role === 'client') redirect('/login')

  const isAdmin = profile.role === 'admin'
  const displayName = profile.full_name || user.email?.split('@')[0] || 'Staff'
  const initials = displayName
    .split(' ')
    .filter(Boolean)
    .map((n: string) => n[0])
    .join('')
    .toUpperCase()
    .slice(0, 2)

  // Admins see how many deletion requests wait for them.
  // A nav badge must never take the whole app down: on error, show none.
  const pendingDeletions = isAdmin
    ? await getPendingDeletionCount().catch((error: unknown) => {
        console.error('[layout] pending deletion count failed', error)
        return 0
      })
    : 0

  // The sidebar remembers expanded/collapsed in the shadcn "sidebar_state" cookie.
  const sidebarOpen = (await cookies()).get('sidebar_state')?.value !== 'false'

  return (
    <SidebarProvider
      defaultOpen={sidebarOpen}
      className="bg-canvas"
      style={{ '--sidebar-width': '220px' } as React.CSSProperties}
    >
      <AppSidebar
        displayName={displayName}
        initials={initials}
        isAdmin={isAdmin}
        pendingDeletions={pendingDeletions}
      />
      <SidebarInset className="h-[calc(100svh-1rem)] overflow-hidden border border-line md:peer-data-[variant=inset]:rounded-lg md:peer-data-[variant=inset]:shadow-none">
        <div className="flex-1 overflow-auto p-6">{children}</div>
      </SidebarInset>
    </SidebarProvider>
  )
}
```

- [ ] **Step 8: Delete `PageTitle`**

```bash
cd "/Users/anhnguyen/Obsidian/Business planning/apps/internal_app"
git rm src/components/layout/PageTitle.tsx
grep -rn "PageTitle" src __tests__
```

Expected: grep prints nothing.

- [ ] **Step 9: Gates + build**

```bash
cd "/Users/anhnguyen/Obsidian/Business planning"
pnpm --filter internal_app type-check
pnpm --filter internal_app test
cd apps/internal_app && npx eslint src/components/layout "src/app/(app)/layout.tsx"
cd "/Users/anhnguyen/Obsidian/Business planning" && pnpm --filter internal_app build
```

Expected: all green; ESLint silent for these files. Old pages still render (they keep their own `<h2>` headings inside the new `p-6` area until Tasks 5–10).

- [ ] **Step 10: Commit**

```bash
cd "/Users/anhnguyen/Obsidian/Business planning"
git add -A apps/internal_app/src/components/layout "apps/internal_app/src/app/(app)/layout.tsx" apps/internal_app/__tests__/components/layout
git commit -m "feat(internal_app): light collapsible sidebar shell with active item

Replaces the dark sidebar and sticky header. Staff still never see Jobs;
the Admin group (deletion requests) is admin-only too.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 5: Cases list

**Files:**
- Modify (rewrite): `apps/internal_app/src/app/(app)/cases/page.tsx`

**Interfaces:**
- Consumes: `getCases({ status })` (unchanged), `CASE_STATUSES`, `CASE_STATUS_TITLES`, `CaseStatusChip`, Task 3 primitives.
- Produces: same URL contract as before: `/cases` and `/cases?status=<CaseStatus>`.

- [ ] **Step 1: Replace `src/app/(app)/cases/page.tsx`**

```tsx
import Link from 'next/link'
import { CalendarClock, FileText, FolderOpen, FolderPlus, Hash, User, CircleDot } from 'lucide-react'
import { getCases } from '@/actions/cases'
import { CASE_STATUSES, CASE_STATUS_TITLES, type CaseStatus } from '@/types'
import { PageHeader } from '@/components/layout/PageHeader'
import { ViewBar } from '@/components/ui/view-bar'
import { DataCell, DataRow, DataTable, type DataColumn } from '@/components/ui/data-table'
import { DateCell, MutedText, NameCell } from '@/components/ui/cells'
import { Chip } from '@/components/ui/chip'
import { EmptyState } from '@/components/ui/empty-state'
import { Button } from '@/components/ui/button'
import CaseStatusChip from '@/components/cases/CaseStatusChip'

export const dynamic = 'force-dynamic'

const COLUMNS: DataColumn[] = [
  { key: 'client', label: 'Client', icon: User, className: 'w-64' },
  { key: 'forms', label: 'Case type / Forms', icon: FileText },
  { key: 'status', label: 'Status', icon: CircleDot },
  { key: 'receipt', label: 'Receipt #', icon: Hash },
  { key: 'created', label: 'Created', icon: CalendarClock },
]

export default async function CasesPage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string }>
}) {
  const params = await searchParams
  const status = params.status as CaseStatus | undefined

  const cases = await getCases({ status })

  const views = [
    { label: 'All Cases', href: '/cases', active: !status },
    ...CASE_STATUSES.map((value) => ({
      label: CASE_STATUS_TITLES[value],
      href: `/cases?status=${value}`,
      active: value === status,
    })),
  ]

  return (
    <>
      <PageHeader
        flush
        icon={FolderOpen}
        title="Cases"
        actions={
          <Button asChild size="sm">
            <Link href="/cases/new">
              <FolderPlus aria-hidden />
              New Case
            </Link>
          </Button>
        }
      />
      <div className="-mx-6 -mb-6">
        <ViewBar views={views} count={cases.length} />
        {cases.length === 0 ? (
          <EmptyState
            icon={FolderOpen}
            title={status ? 'No cases with this status' : 'No cases yet'}
            action={status ? { label: 'Show all cases', href: '/cases' } : { label: 'Create new case', href: '/cases/new' }}
          />
        ) : (
          <DataTable columns={COLUMNS} footer={`${cases.length} case${cases.length !== 1 ? 's' : ''}`}>
            {cases.map((c: any) => {
              const client = c.primary_client
              const forms = c.case_forms ?? []
              const receipts = forms.filter((f: any) => f.receipt_number)
              const initials = client
                ? `${client.first_name?.[0] ?? ''}${client.last_name?.[0] ?? ''}`.toUpperCase()
                : '??'

              return (
                <DataRow key={c.id}>
                  <DataCell>
                    <NameCell
                      href={`/cases/${c.id}`}
                      initials={initials}
                      name={client ? `${client.last_name}, ${client.first_name}` : 'Unknown'}
                      sub={client?.a_number ? `A# ${client.a_number}` : `#${c.id.slice(0, 8).toUpperCase()}`}
                    />
                  </DataCell>
                  <DataCell>
                    <span className="flex items-center gap-1">
                      <span className="mr-1 text-fg-secondary capitalize">{c.case_type}</span>
                      {forms.map((f: any) => (
                        <Chip key={f.id} className="uppercase">
                          {f.form_type}
                        </Chip>
                      ))}
                    </span>
                  </DataCell>
                  <DataCell>
                    <CaseStatusChip status={c.status} />
                  </DataCell>
                  <DataCell className="font-mono text-xs">
                    {receipts.length > 0 ? (
                      receipts
                        .slice(0, 2)
                        .map((f: any) => f.receipt_number)
                        .join(', ')
                    ) : (
                      <MutedText>—</MutedText>
                    )}
                  </DataCell>
                  <DataCell>
                    <DateCell value={c.created_at} />
                  </DataCell>
                </DataRow>
              )
            })}
          </DataTable>
        )}
      </div>
    </>
  )
}
```

(The local `FILTER_LABELS` map is gone; its sentence-case names now live in `CASE_STATUS_TITLES`, shared with the chip.)

- [ ] **Step 2: Gates**

```bash
cd "/Users/anhnguyen/Obsidian/Business planning"
pnpm --filter internal_app type-check
pnpm --filter internal_app test
cd apps/internal_app && npx eslint "src/app/(app)/cases/page.tsx"
grep -rn "CASE_STATUS_COLORS" src
```

Expected: green. ESLint shows only `no-explicit-any` lines (4 were there before: the `c: any` / `f: any` rows from `getCases`; typing them is out of scope). The grep lists only `types/index.ts` and `CaseStatusChip.tsx`.

- [ ] **Step 3: Commit**

```bash
cd "/Users/anhnguyen/Obsidian/Business planning"
git add "apps/internal_app/src/app/(app)/cases/page.tsx"
git commit -m "feat(internal_app): Cases list in Twenty table style

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 6: Clients list

**Files:**
- Modify (rewrite): `apps/internal_app/src/app/(app)/clients/page.tsx`

**Interfaces:**
- Consumes: `getClients(q)` (unchanged), `getInitials`, Task 2–3 primitives.
- Produces: same URL contract: `/clients`, `/clients?q=…`. Contact is split into separate Phone and Email chip columns (Twenty's Url-style chips).

- [ ] **Step 1: Replace `src/app/(app)/clients/page.tsx`**

```tsx
import Link from 'next/link'
import { AtSign, Briefcase, Hash, Phone, Plus, Upload, UserPlus, User, Users } from 'lucide-react'
import { getClients } from '@/actions/clients'
import { getInitials } from '@/lib/utils'
import type { ServiceTag } from '@/types'
import type { ChipTone } from '@/lib/ui/chip-tones'
import { PageHeader } from '@/components/layout/PageHeader'
import { ViewBar } from '@/components/ui/view-bar'
import { DataCell, DataRow, DataTable, type DataColumn } from '@/components/ui/data-table'
import { MutedText, NameCell } from '@/components/ui/cells'
import { Chip } from '@/components/ui/chip'
import { EmptyState } from '@/components/ui/empty-state'
import { Button } from '@/components/ui/button'

export const dynamic = 'force-dynamic'

const SERVICE_TONES: Record<ServiceTag, ChipTone> = {
  immigration: 'teal',
  tax: 'amber',
  insurance: 'blue',
  ai: 'purple',
}

const COLUMNS: DataColumn[] = [
  { key: 'client', label: 'Client', icon: User, className: 'w-72' },
  { key: 'phone', label: 'Phone', icon: Phone },
  { key: 'email', label: 'Email', icon: AtSign },
  { key: 'a_number', label: 'A-Number', icon: Hash },
  { key: 'services', label: 'Services', icon: Briefcase },
  { key: 'actions', label: 'Actions', icon: Plus, className: 'w-32' },
]

export default async function ClientsPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string }>
}) {
  const params = await searchParams
  const clients = await getClients(params.q)

  return (
    <>
      <PageHeader
        flush
        icon={Users}
        title="Clients"
        actions={
          <>
            <Button asChild variant="outline" size="sm">
              <Link href="/clients/bulk-import">
                <Upload aria-hidden />
                Bulk Import
              </Link>
            </Button>
            <Button asChild size="sm">
              <Link href="/clients/new">
                <UserPlus aria-hidden />
                New Client
              </Link>
            </Button>
          </>
        }
      />
      <div className="-mx-6 -mb-6">
        <ViewBar
          views={[{ label: params.q ? 'Search results' : 'All Clients', href: '/clients', active: true }]}
          count={clients.length}
          search={{
            name: 'q',
            placeholder: 'Search name, A-Number, phone, email…',
            defaultValue: params.q,
            clearHref: '/clients',
          }}
        />
        {clients.length === 0 ? (
          <EmptyState
            icon={Users}
            title={params.q ? `No clients matching "${params.q}"` : 'No clients yet'}
            action={params.q ? { label: 'Clear search', href: '/clients' } : { label: 'Add your first client', href: '/clients/new' }}
          />
        ) : (
          <DataTable columns={COLUMNS} footer={`${clients.length} client${clients.length !== 1 ? 's' : ''}`}>
            {clients.map((client: any) => {
              const services: ServiceTag[] = client.services_used ?? []
              return (
                <DataRow key={client.id}>
                  <DataCell>
                    <NameCell
                      href={`/clients/${client.id}`}
                      initials={getInitials(client.first_name, client.last_name)}
                      name={`${client.last_name}, ${client.first_name}${client.middle_name ? ` ${client.middle_name}` : ''}`}
                    />
                  </DataCell>
                  <DataCell>{client.phone ? <Chip>{client.phone}</Chip> : <MutedText>—</MutedText>}</DataCell>
                  <DataCell>{client.email ? <Chip>{client.email}</Chip> : <MutedText>—</MutedText>}</DataCell>
                  <DataCell className="font-mono text-xs">
                    {client.a_number ? `A# ${client.a_number}` : <MutedText>—</MutedText>}
                  </DataCell>
                  <DataCell>
                    {services.length === 0 ? (
                      <MutedText>None</MutedText>
                    ) : (
                      <span className="flex gap-1">
                        {services.map((s) => (
                          <Chip key={s} tone={SERVICE_TONES[s] ?? 'gray'} className="capitalize">
                            {s}
                          </Chip>
                        ))}
                      </span>
                    )}
                  </DataCell>
                  <DataCell>
                    <Link
                      href={`/cases/new?clientId=${client.id}`}
                      className="inline-flex items-center gap-1 text-xs text-fg-secondary hover:text-fg hover:underline"
                    >
                      <Plus className="size-3" aria-hidden />
                      New Case
                    </Link>
                  </DataCell>
                </DataRow>
              )
            })}
          </DataTable>
        )}
      </div>
    </>
  )
}
```

- [ ] **Step 2: Gates**

```bash
cd "/Users/anhnguyen/Obsidian/Business planning"
pnpm --filter internal_app type-check
pnpm --filter internal_app test
cd apps/internal_app && npx eslint "src/app/(app)/clients/page.tsx"
```

Expected: green; ESLint shows only the pre-existing `client: any` line.

- [ ] **Step 3: Commit**

```bash
cd "/Users/anhnguyen/Obsidian/Business planning"
git add "apps/internal_app/src/app/(app)/clients/page.tsx"
git commit -m "feat(internal_app): Clients list in Twenty table style

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 7: Leads list

**Files:**
- Modify (rewrite): `apps/internal_app/src/app/(app)/leads/page.tsx`
- Modify (rewrite): `apps/internal_app/src/components/leads/LeadStatusBadge.tsx`

**Interfaces:**
- Consumes: `getLeads`, `LEADS_PAGE_SIZE`, `isCurrentUserAdmin` (unchanged).
- Produces: same URL contract: `q`, `status`, `page`, `hidden=1` (admin only). Status chips become the ViewBar views; "Hidden" moves into the Filter menu (Visibility group, admins only); pagination moves into the table footer. `LeadStatusBadge({ status })` keeps its API (also used by `LeadSummaryPanel`).

- [ ] **Step 1: Replace `src/components/leads/LeadStatusBadge.tsx`**

```tsx
import type { LeadStatus } from '@mannaos/n400-growth'
import type { ChipTone } from '@/lib/ui/chip-tones'
import { Chip } from '@/components/ui/chip'

const STATUS_TONES: Record<LeadStatus, ChipTone> = {
  cold: 'gray',
  warm: 'amber',
  hot: 'red',
  sales_ready: 'teal',
}

const STATUS_LABELS: Record<LeadStatus, string> = {
  cold: 'Cold',
  warm: 'Warm',
  hot: 'Hot',
  sales_ready: 'Sales Ready',
}

export default function LeadStatusBadge({ status }: { status: LeadStatus }) {
  return (
    <Chip tone={STATUS_TONES[status] ?? 'gray'} dot>
      {STATUS_LABELS[status] ?? status}
    </Chip>
  )
}
```

- [ ] **Step 2: Replace `src/app/(app)/leads/page.tsx`**

```tsx
import Link from 'next/link'
import { BadgeCheck, CalendarDays, Flame, Gauge, Milestone, TrendingUp, User, Activity } from 'lucide-react'
import { getLeads } from '@/actions/leads'
import { LEADS_PAGE_SIZE } from '@/lib/n400/leads-shape'
import LeadStatusBadge from '@/components/leads/LeadStatusBadge'
import type { LeadStatus } from '@mannaos/n400-growth'
import { isCurrentUserAdmin } from '@/lib/auth/is-admin'
import { PageHeader } from '@/components/layout/PageHeader'
import { ViewBar } from '@/components/ui/view-bar'
import { DataCell, DataRow, DataTable, type DataColumn } from '@/components/ui/data-table'
import { MutedText, NameCell } from '@/components/ui/cells'
import { Chip } from '@/components/ui/chip'
import { EmptyState } from '@/components/ui/empty-state'
import { Button } from '@/components/ui/button'

export const dynamic = 'force-dynamic'

// Record<LeadStatus, ...> ties this map to the union: adding a fifth status
// without adding it here fails to compile, instead of silently missing a
// view. '' ("All") is not part of LeadStatus, so it's added separately.
const STATUS_LABELS: Record<LeadStatus, string> = {
  sales_ready: 'Sales Ready',
  hot: 'Hot',
  warm: 'Warm',
  cold: 'Cold',
}

const COLUMNS: DataColumn[] = [
  { key: 'lead', label: 'Lead', icon: User, className: 'w-80' },
  { key: 'score', label: 'Score', icon: Gauge },
  { key: 'stage', label: 'Stage', icon: Milestone },
  { key: 'streak', label: 'Streak', icon: Flame },
  { key: 'active', label: 'Last active', icon: Activity },
  { key: 'interview', label: 'Interview', icon: CalendarDays },
]

function initialsOf(name: string | null, email: string | null): string {
  const source = name?.trim() || email?.split('@')[0] || '?'
  return source
    .split(/[\s._-]+/)
    .filter(Boolean)
    .map((part) => part[0])
    .join('')
    .toUpperCase()
    .slice(0, 2)
}

function formatDate(value: string | null): string {
  if (!value) return '—'
  return new Date(value).toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  })
}

export default async function LeadsPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; status?: string; page?: string; hidden?: string }>
}) {
  const params = await searchParams
  const requestedPage = Number(params.page ?? '1') || 1
  // Only admins can hide leads, so only they get the Hidden view.
  const isAdmin = await isCurrentUserAdmin()
  const showHidden = isAdmin && params.hidden === '1'
  const { leads, total, page, convertedClientIds } = await getLeads({
    q: params.q,
    status: params.status,
    page: requestedPage,
    hidden: showHidden,
  })

  const totalPages = Math.max(1, Math.ceil(total / LEADS_PAGE_SIZE))
  const hasFilters = Boolean(params.q || params.status || showHidden)

  const linkFor = (overrides: Record<string, string | undefined>) => {
    const next = new URLSearchParams()
    const merged = {
      q: params.q,
      status: params.status,
      hidden: showHidden ? '1' : undefined,
      ...overrides,
    }
    for (const [key, value] of Object.entries(merged)) {
      if (value) next.set(key, value)
    }
    const qs = next.toString()
    return qs ? `/leads?${qs}` : '/leads'
  }

  const views = [
    { label: 'All leads', href: linkFor({ status: undefined, page: undefined }), active: !params.status },
    ...(Object.keys(STATUS_LABELS) as LeadStatus[]).map((value) => ({
      label: STATUS_LABELS[value],
      href: linkFor({ status: value, page: undefined }),
      active: params.status === value,
    })),
  ]

  const filters = isAdmin
    ? [
        {
          label: 'Visibility',
          options: [
            { label: 'Active leads', href: linkFor({ hidden: undefined, page: undefined }), active: !showHidden },
            { label: 'Hidden leads', href: linkFor({ hidden: '1', page: undefined }), active: showHidden },
          ],
        },
      ]
    : undefined

  return (
    <>
      <PageHeader flush icon={TrendingUp} title={showHidden ? 'Leads · Hidden' : 'Leads'} />
      <div className="-mx-6 -mb-6">
        <ViewBar
          views={views}
          count={total}
          search={{
            name: 'q',
            placeholder: 'Search name or email…',
            defaultValue: params.q,
            keep: { status: params.status, hidden: showHidden ? '1' : undefined },
            clearHref: linkFor({ q: undefined, page: undefined }),
          }}
          filters={filters}
        />
        {leads.length === 0 ? (
          total === 0 ? (
            <EmptyState
              icon={TrendingUp}
              title={hasFilters ? 'No leads match these filters' : 'No leads yet'}
              action={hasFilters ? { label: 'Clear filters', href: '/leads' } : undefined}
            />
          ) : (
            <EmptyState
              icon={TrendingUp}
              title="That page is past the end of the list."
              action={{ label: 'Back to the first page', href: linkFor({ page: undefined }) }}
            />
          )
        ) : (
          <DataTable
            columns={COLUMNS}
            footer={
              <div className="flex w-full items-center justify-between">
                <span>
                  {total} {showHidden ? 'hidden' : 'N400Ready'} {total === 1 ? 'lead' : 'leads'}, highest score first
                  {totalPages > 1 && ` · page ${page} of ${totalPages}`}
                </span>
                {totalPages > 1 && (
                  <span className="flex gap-1">
                    {page > 1 && (
                      <Button asChild variant="outline" size="xs">
                        <Link href={linkFor({ page: String(page - 1) })}>Previous</Link>
                      </Button>
                    )}
                    {page < totalPages && (
                      <Button asChild variant="outline" size="xs">
                        <Link href={linkFor({ page: String(page + 1) })}>Next</Link>
                      </Button>
                    )}
                  </span>
                )}
              </div>
            }
          >
            {leads.map((lead) => (
              <DataRow key={lead.user_id}>
                <DataCell>
                  <span className="flex items-center gap-2">
                    <NameCell
                      href={`/leads/${lead.user_id}`}
                      initials={initialsOf(lead.full_name, lead.email)}
                      name={lead.full_name || 'Unnamed'}
                      sub={lead.email ?? undefined}
                    />
                    {convertedClientIds[lead.user_id] && (
                      <Chip tone="teal">
                        <BadgeCheck className="size-3" aria-hidden />
                        Client
                      </Chip>
                    )}
                  </span>
                </DataCell>
                <DataCell>
                  <span className="flex items-center gap-2">
                    <span className="font-medium tabular-nums">{lead.effective_score}</span>
                    <LeadStatusBadge status={lead.effective_status} />
                  </span>
                </DataCell>
                <DataCell className="capitalize">
                  {lead.journey_stage ? lead.journey_stage.replace(/_/g, ' ') : <MutedText>—</MutedText>}
                </DataCell>
                <DataCell className="tabular-nums">{lead.current_streak ?? 0}</DataCell>
                <DataCell className="text-fg-secondary">{formatDate(lead.last_activity_date)}</DataCell>
                <DataCell className="text-fg-secondary">{formatDate(lead.interview_date)}</DataCell>
              </DataRow>
            ))}
          </DataTable>
        )}
      </div>
    </>
  )
}
```

- [ ] **Step 3: Gates**

```bash
cd "/Users/anhnguyen/Obsidian/Business planning"
pnpm --filter internal_app type-check
pnpm --filter internal_app test
cd apps/internal_app && npx eslint "src/app/(app)/leads/page.tsx" src/components/leads/LeadStatusBadge.tsx
```

Expected: green; ESLint silent.

- [ ] **Step 4: Commit**

```bash
cd "/Users/anhnguyen/Obsidian/Business planning"
git add "apps/internal_app/src/app/(app)/leads/page.tsx" apps/internal_app/src/components/leads/LeadStatusBadge.tsx
git commit -m "feat(internal_app): Leads list in Twenty table style; hidden view in Filter menu

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 8: Jobs list

**Files:**
- Modify (rewrite): `apps/internal_app/src/app/(app)/jobs/page.tsx`
- Modify (rewrite): `apps/internal_app/src/components/jobs/JobStatusBadge.tsx`
- Modify: `apps/internal_app/src/components/jobs/JobProgressBar.tsx`

**Interfaces:**
- Consumes: `getJobs`, `parseJobFilters`, `buildJobsHref`, `JOB_SERVICE_TYPES`, `SERVICE_LABELS`, `deriveProgress` (all unchanged).
- Produces: same URL contract: `status` and `service`, each single-valued as `parseJobFilters` reads them today (the spec's "checkbox" wording is not a reason to change the parameter format). Status → ViewBar views; Service → Filter menu. `JobStatusBadge({ status })` keeps its API (also used by `/jobs/[id]` and `/clients/[id]`).

- [ ] **Step 1: Replace `src/components/jobs/JobStatusBadge.tsx`**

```tsx
import type { JobStatus } from '@/lib/jobs/progress'
import type { ChipTone } from '@/lib/ui/chip-tones'
import { Chip } from '@/components/ui/chip'

const TONES: Record<JobStatus, ChipTone> = {
  open: 'blue',
  in_progress: 'amber',
  complete: 'green',
}

const LABELS: Record<JobStatus, string> = {
  open: 'Open',
  in_progress: 'In progress',
  complete: 'Complete',
}

export default function JobStatusBadge({ status }: { status: JobStatus }) {
  return (
    <Chip tone={TONES[status] ?? 'gray'} dot>
      {LABELS[status] ?? status}
    </Chip>
  )
}
```

- [ ] **Step 2: Restyle `src/components/jobs/JobProgressBar.tsx`**

Replace the whole file with:

```tsx
import { formatProgressLabel, type Progress } from '@/lib/jobs/progress'

export default function JobProgressBar({
  progress,
  stepCount,
}: {
  progress: Progress
  stepCount: number
}) {
  return (
    <div className="flex items-center gap-3 min-w-36">
      <div
        className="h-1.5 flex-1 overflow-hidden rounded-full bg-line"
        role="progressbar"
        aria-label="Job progress"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={progress.percent}
      >
        <div className="h-full rounded-full bg-brand" style={{ width: `${progress.percent}%` }} />
      </div>
      <span className="min-w-16 whitespace-nowrap text-right text-xs text-fg-tertiary tabular-nums">
        {formatProgressLabel(progress, stepCount)}
      </span>
    </div>
  )
}
```

(The width stays an inline `style` because it is data, not a colour.)

- [ ] **Step 3: Replace `src/app/(app)/jobs/page.tsx`**

```tsx
import Link from 'next/link'
import { BriefcaseBusiness, CalendarClock, CircleDot, DollarSign, ListChecks, Plus, User } from 'lucide-react'
import { getJobs } from '@/actions/jobs'
import JobProgressBar from '@/components/jobs/JobProgressBar'
import JobStatusBadge from '@/components/jobs/JobStatusBadge'
import {
  JOB_SERVICE_TYPES,
  SERVICE_LABELS,
  buildJobsHref,
  parseJobFilters,
  type JobFilters,
} from '@/lib/jobs/filters'
import { deriveProgress } from '@/lib/jobs/progress'
import { formatCurrency, formatDate } from '@/lib/utils'
import { PageHeader } from '@/components/layout/PageHeader'
import { ViewBar } from '@/components/ui/view-bar'
import { DataCell, DataRow, DataTable, type DataColumn } from '@/components/ui/data-table'
import { MutedText } from '@/components/ui/cells'
import { Chip } from '@/components/ui/chip'
import { EmptyState } from '@/components/ui/empty-state'
import { Button } from '@/components/ui/button'

export const dynamic = 'force-dynamic'

const STATUS_VIEWS: Array<{ label: string; value: JobFilters['status'] }> = [
  { label: 'All jobs', value: undefined },
  { label: 'Open', value: 'open' },
  { label: 'In progress', value: 'in_progress' },
  { label: 'Complete', value: 'complete' },
]

const SERVICE_OPTIONS: Array<{ label: string; value: JobFilters['service'] }> = [
  { label: 'All services', value: undefined },
  ...JOB_SERVICE_TYPES.map((value) => ({ label: SERVICE_LABELS[value], value })),
]

const COLUMNS: DataColumn[] = [
  { key: 'client', label: 'Client', icon: User, className: 'w-56' },
  { key: 'job', label: 'Job', icon: BriefcaseBusiness },
  { key: 'progress', label: 'Progress', icon: ListChecks, className: 'w-56' },
  { key: 'fee', label: 'Fee', icon: DollarSign },
  { key: 'status', label: 'Status', icon: CircleDot },
  { key: 'deadline', label: 'Deadline', icon: CalendarClock },
]

export default async function JobsPage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string | string[]; service?: string | string[] }>
}) {
  const filters = parseJobFilters(await searchParams)
  const hasFilters = Boolean(filters.status || filters.service)
  const jobs = await getJobs(filters)

  return (
    <>
      <PageHeader
        flush
        icon={BriefcaseBusiness}
        title="Jobs"
        actions={
          <Button asChild size="sm">
            <Link href="/jobs/new">
              <Plus aria-hidden />
              New Job
            </Link>
          </Button>
        }
      />
      <div className="-mx-6 -mb-6">
        <ViewBar
          views={STATUS_VIEWS.map((view) => ({
            label: view.label,
            href: buildJobsHref({ ...filters, status: view.value }),
            active: filters.status === view.value,
          }))}
          count={jobs.length}
          filters={[
            {
              label: 'Service',
              options: SERVICE_OPTIONS.map((option) => ({
                label: option.label,
                href: buildJobsHref({ ...filters, service: option.value }),
                active: filters.service === option.value,
              })),
            },
          ]}
        />
        {jobs.length === 0 ? (
          <EmptyState
            icon={BriefcaseBusiness}
            title={hasFilters ? 'No jobs match these filters.' : 'No jobs yet'}
            action={hasFilters ? { label: 'Clear filters', href: '/jobs' } : { label: 'New Job', href: '/jobs/new' }}
          />
        ) : (
          <DataTable columns={COLUMNS} footer={`${jobs.length} job${jobs.length !== 1 ? 's' : ''}`}>
            {jobs.map((job) => (
              <DataRow key={job.id}>
                <DataCell className="font-medium">
                  {job.client ? `${job.client.last_name}, ${job.client.first_name}` : <MutedText>—</MutedText>}
                </DataCell>
                <DataCell>
                  <span className="flex items-center gap-2">
                    <Link href={`/jobs/${job.id}`} className="truncate font-medium hover:underline">
                      {job.description || 'Untitled job'}
                    </Link>
                    <Chip>{SERVICE_LABELS[job.service_type]}</Chip>
                  </span>
                </DataCell>
                <DataCell>
                  <JobProgressBar progress={deriveProgress(job.steps)} stepCount={job.steps.length} />
                </DataCell>
                <DataCell className="tabular-nums">{formatCurrency(job.fee)}</DataCell>
                <DataCell>
                  <JobStatusBadge status={job.status} />
                </DataCell>
                <DataCell className="text-fg-secondary">{formatDate(job.deadline) || <MutedText>—</MutedText>}</DataCell>
              </DataRow>
            ))}
          </DataTable>
        )}
      </div>
    </>
  )
}
```

- [ ] **Step 4: Gates + build**

```bash
cd "/Users/anhnguyen/Obsidian/Business planning"
pnpm --filter internal_app type-check
pnpm --filter internal_app test
cd apps/internal_app && npx eslint "src/app/(app)/jobs/page.tsx" src/components/jobs
cd "/Users/anhnguyen/Obsidian/Business planning" && pnpm --filter internal_app build
```

Expected: green; ESLint silent for these files; build green.

- [ ] **Step 5: Commit**

```bash
cd "/Users/anhnguyen/Obsidian/Business planning"
git add "apps/internal_app/src/app/(app)/jobs/page.tsx" apps/internal_app/src/components/jobs
git commit -m "feat(internal_app): Jobs list in Twenty table style; service in Filter menu

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 9: Consultations, Deletion requests, Notifications

**Files:**
- Modify (rewrite): `apps/internal_app/src/app/(app)/consultations/page.tsx`
- Modify (rewrite): `apps/internal_app/src/app/(app)/deletion-requests/page.tsx`
- Modify (rewrite): `apps/internal_app/src/app/(app)/notifications/page.tsx`

**Interfaces:**
- Consumes: unchanged data functions (`getConsultations`, `getDeletionRequests`, the notifications query). `ConsultationCard` and `DecisionButtons` are restyled in Task 10, not here.
- Produces: same URL contracts (`/consultations?tab=…&lead=…`). Consultations tabs become Twenty underline tabs. Notifications loses the "Mark all as read" button (it had no handler).

- [ ] **Step 1: Replace `src/app/(app)/consultations/page.tsx`**

```tsx
import Link from 'next/link'
import { getConsultations } from '@/actions/consultations'
import ConsultationCard from '@/components/consultations/ConsultationCard'
import { Headset } from 'lucide-react'
import { PageHeader } from '@/components/layout/PageHeader'
import { EmptyState } from '@/components/ui/empty-state'
import { isUuid } from '@/lib/n400/lead-prefill'
import {
  INBOX_TABS,
  firstTabWithRows,
  inboxTab,
  sortForTab,
  type InboxTab,
} from '@/lib/n400/consultation'

export const dynamic = 'force-dynamic'

const TAB_LABELS: Record<InboxTab, string> = {
  open: 'Open',
  follow_up: 'Follow-up',
  closed: 'Closed',
}

export default async function ConsultationsPage({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string; lead?: string }>
}) {
  const params = await searchParams
  const lead = isUuid(params.lead) ? params.lead : null

  const { rows: allRows, closedCapped, convertedClientIds } = await getConsultations(lead ?? undefined)
  const rows = allRows
  const byTab: Record<InboxTab, typeof rows> = { open: [], follow_up: [], closed: [] }
  for (const row of rows) byTab[inboxTab(row)].push(row)
  const tab: InboxTab = INBOX_TABS.includes(params.tab as InboxTab)
    ? (params.tab as InboxTab)
    : lead
      ? firstTabWithRows({
          open: byTab.open.length,
          follow_up: byTab.follow_up.length,
          closed: byTab.closed.length,
        })
      : 'open'
  const waiting = rows.filter((r) => r.status === 'new').length
  const visible = sortForTab(byTab[tab], tab)
  const leadQuery = lead ? `lead=${lead}` : ''
  const tabHref = (t: InboxTab) => {
    const q = [t === 'open' && !lead ? '' : `tab=${t}`, leadQuery].filter(Boolean).join('&')
    return q ? `/consultations?${q}` : '/consultations'
  }

  return (
    <>
      <PageHeader
        icon={Headset}
        title="Consultations"
        actions={
          <span className="text-xs text-fg-tertiary">
            {waiting === 0
              ? lead
                ? 'Nothing waiting from this lead'
                : 'Nobody waiting for a call'
              : lead
                ? `${waiting} waiting for a call from this lead`
                : `${waiting} waiting for a call`}
            {closedCapped && tab === 'closed' && ' · Closed shows the 500 most recently updated'}
          </span>
        }
      />
      <div className="max-w-4xl space-y-4">
      {lead && (
        <p className="text-sm text-fg-secondary">
          Showing requests from this lead ·{' '}
          <Link
            href={tab === 'open' ? '/consultations' : `/consultations?tab=${tab}`}
            className="font-medium text-primary hover:underline"
          >
            Show all
          </Link>
        </p>
      )}

      <nav className="-mx-6 flex gap-4 border-b border-line px-6" aria-label="Inbox tabs">
        {INBOX_TABS.map((t) => (
          <Link
            key={t}
            href={tabHref(t)}
            aria-current={t === tab ? 'page' : undefined}
            className={`-mb-px border-b-2 py-2 text-sm transition-colors ${
              t === tab ? 'border-fg font-medium text-fg' : 'border-transparent text-fg-tertiary hover:text-fg-secondary'
            }`}
          >
            {TAB_LABELS[t]} <span className="text-fg-tertiary">{byTab[t].length}</span>
          </Link>
        ))}
      </nav>

      {visible.length === 0 ? (
        <EmptyState icon={Headset} title={`No ${TAB_LABELS[tab].toLowerCase()} requests`} />
      ) : (
        <div className="space-y-3">
          {visible.map((row) => (
            <ConsultationCard
              key={row.id}
              row={row}
              clientId={convertedClientIds[row.user_id] ?? null}
              showAge={tab === 'follow_up'}
            />
          ))}
        </div>
      )}
      </div>
    </>
  )
}
```

- [ ] **Step 2: Replace `src/app/(app)/deletion-requests/page.tsx`**

```tsx
import Link from 'next/link'
import { getDeletionRequests } from '@/actions/deletion-requests'
import { isCurrentUserAdmin } from '@/lib/auth/is-admin'
import { actionLabel, entityHref, type DeletionRequestRow } from '@/lib/deletion/requests'
import DecisionButtons from '@/components/deletion/DecisionButtons'
import { Trash2 } from 'lucide-react'
import { PageHeader } from '@/components/layout/PageHeader'
import { Chip } from '@/components/ui/chip'
import type { ChipTone } from '@/lib/ui/chip-tones'

export const dynamic = 'force-dynamic'

const STATUS_TONE: Record<DeletionRequestRow['status'], ChipTone> = {
  pending: 'amber',
  approved: 'teal',
  rejected: 'gray',
}

function formatDate(value: string | null): string {
  if (!value) return '—'
  return new Date(value).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })
}

function ItemCell({ row }: { row: DeletionRequestRow }) {
  // Approved case/client rows point at something that no longer exists.
  const gone = row.status === 'approved' && row.entity_type !== 'lead'
  return (
    <div>
      <p className="text-xs text-fg-tertiary">
        {actionLabel(row.entity_type)}
      </p>
      {gone ? (
        <p className="text-sm font-medium text-fg-secondary">{row.entity_label}</p>
      ) : (
        <Link
          href={entityHref(row.entity_type, row.entity_id)}
          className="text-sm font-medium text-fg hover:underline"
        >
          {row.entity_label}
        </Link>
      )}
    </div>
  )
}

export default async function DeletionRequestsPage() {
  const [isAdmin, { pending, decided, names }] = await Promise.all([
    isCurrentUserAdmin(),
    getDeletionRequests(),
  ])
  const who = (id: string | null) => (id ? names[id] ?? 'Unknown' : '—')

  return (
    <>
      <PageHeader
        icon={Trash2}
        title="Deletion requests"
        actions={
          <span className="text-xs text-fg-tertiary">
            {isAdmin ? `${pending.length} waiting for you` : 'Your requests to delete a case or client, or hide a lead'}
          </span>
        }
      />
      <div className="max-w-5xl space-y-6">
      <section className="space-y-2">
        <h3 className="text-sm font-medium text-fg-secondary">Pending</h3>
        {pending.length === 0 ? (
          <p className="rounded-lg border border-line py-6 text-center text-sm text-fg-tertiary">Nothing waiting.</p>
        ) : (
          <ul className="divide-y divide-line-light rounded-lg border border-line">
            {pending.map((row) => (
              <li key={row.id} className="flex items-start justify-between gap-6 px-4 py-3">
                <div className="space-y-1 min-w-0">
                  <ItemCell row={row} />
                  <p className="text-sm break-words text-fg-secondary">“{row.reason}”</p>
                  <p className="text-xs text-fg-tertiary">
                    {who(row.requested_by)} · {formatDate(row.created_at)}
                  </p>
                </div>
                {isAdmin && <DecisionButtons requestId={row.id} action={actionLabel(row.entity_type)} />}
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="space-y-2">
        <h3 className="text-sm font-medium text-fg-secondary">History</h3>
        {decided.length === 0 ? (
          <p className="rounded-lg border border-line py-6 text-center text-sm text-fg-tertiary">No decisions yet.</p>
        ) : (
          <ul className="divide-y divide-line-light rounded-lg border border-line">
            {decided.map((row) => (
              <li key={row.id} className="flex items-start justify-between gap-6 px-4 py-3">
                <div className="space-y-1 min-w-0">
                  <ItemCell row={row} />
                  <p className="text-sm break-words text-fg-secondary">“{row.reason}”</p>
                  <p className="text-xs text-fg-tertiary">
                    Asked by {who(row.requested_by)} · {formatDate(row.created_at)} · decided by{' '}
                    {who(row.decided_by)} · {formatDate(row.decided_at)}
                  </p>
                  {row.decision_note && (
                    <p className="text-xs text-fg-secondary">Note: {row.decision_note}</p>
                  )}
                </div>
                <Chip tone={STATUS_TONE[row.status]} dot className="shrink-0 capitalize">
                  {row.status}
                </Chip>
              </li>
            ))}
          </ul>
        )}
      </section>
      </div>
    </>
  )
}
```

- [ ] **Step 3: Replace `src/app/(app)/notifications/page.tsx`**

```tsx
import { createClient } from '@/lib/supabase/server'
import Link from 'next/link'
import { timeAgo } from '@/lib/utils'
import { Bell } from 'lucide-react'
import { PageHeader } from '@/components/layout/PageHeader'
import { EmptyState } from '@/components/ui/empty-state'
import { Button } from '@/components/ui/button'

export const dynamic = 'force-dynamic'

export default async function NotificationsPage() {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()

  const { data: notifications } = await supabase
    .from('notifications')
    .select('*, case:cases(id, primary_client:clients!cases_primary_client_id_fkey(first_name, last_name))')
    .eq('staff_id', user?.id)
    .order('created_at', { ascending: false })
    .limit(50)

  const items = notifications ?? []
  const unreadCount = items.filter((n: any) => !n.read).length

  return (
    <>
      <PageHeader
        icon={Bell}
        title="Notifications"
        actions={<span className="text-xs text-fg-tertiary">{unreadCount > 0 ? `${unreadCount} unread` : 'All caught up'}</span>}
      />
      <div className="max-w-3xl">
        {items.length === 0 ? (
          <EmptyState icon={Bell} title="No notifications yet" />
        ) : (
          <ul className="divide-y divide-line-light rounded-lg border border-line">
            {items.map((n: any) => (
              <li key={n.id} className="flex items-start justify-between gap-4 px-4 py-3">
                <div className="flex min-w-0 items-start gap-3">
                  <span
                    aria-hidden
                    className={`mt-1.5 size-1.5 shrink-0 rounded-full ${n.read ? 'bg-transparent' : 'bg-brand'}`}
                  />
                  <div className="min-w-0">
                    <p className={`text-sm ${n.read ? 'text-fg-secondary' : 'font-medium text-fg'}`}>{n.message}</p>
                    {n.case?.id && (
                      <p className="mt-0.5 text-xs text-fg-tertiary">
                        Case #{n.case.id.slice(0, 8).toUpperCase()}
                        {n.case.primary_client &&
                          ` · ${n.case.primary_client.last_name}, ${n.case.primary_client.first_name}`}
                      </p>
                    )}
                    <p className="mt-0.5 text-xs text-fg-tertiary">{timeAgo(n.created_at)}</p>
                  </div>
                </div>
                {n.case?.id && (
                  <Button asChild variant="ghost" size="xs">
                    <Link href={`/cases/${n.case.id}`}>View case</Link>
                  </Button>
                )}
              </li>
            ))}
          </ul>
        )}
      </div>
    </>
  )
}
```

- [ ] **Step 4: Gates**

```bash
cd "/Users/anhnguyen/Obsidian/Business planning"
pnpm --filter internal_app type-check
pnpm --filter internal_app test
cd apps/internal_app && npx eslint "src/app/(app)/consultations" "src/app/(app)/deletion-requests" "src/app/(app)/notifications"
grep -nE "slate-|#006970|#3AAFB9|boxShadow|material-symbols" "src/app/(app)/consultations/page.tsx" "src/app/(app)/deletion-requests/page.tsx" "src/app/(app)/notifications/page.tsx"
```

Expected: green; ESLint shows only the two pre-existing `n: any` lines in notifications; the grep prints nothing.

- [ ] **Step 5: Commit**

```bash
cd "/Users/anhnguyen/Obsidian/Business planning"
git add "apps/internal_app/src/app/(app)/consultations/page.tsx" "apps/internal_app/src/app/(app)/deletion-requests/page.tsx" "apps/internal_app/src/app/(app)/notifications/page.tsx"
git commit -m "feat(internal_app): restyle Consultations, Deletion requests, Notifications

Drops the Mark all as read button on Notifications, which had no handler.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 10: Detail pages, forms, Dashboard, PDF, Tracker, Login (outer layer only)

This task is a sweep. It changes **classes, icons and the page header only**: no layout restructuring, no field names, no server actions, no validation, no data. Do it in three commits, one per group below.

**Groups and files** (all under `apps/internal_app/src/`):

- **10a — Cases & clients:** `app/(app)/cases/[id]/page.tsx`, `app/(app)/cases/[id]/filing/[formId]/page.tsx`, `app/(app)/cases/[id]/pdf/[formId]/page.tsx`, `app/(app)/cases/new/page.tsx`, `app/(app)/clients/[id]/page.tsx`, `app/(app)/clients/[id]/edit/page.tsx`, `app/(app)/clients/new/page.tsx`, `components/cases/*.tsx` (except `CaseStatusChip.tsx`), `components/clients/*.tsx`, `components/filing/CopyPasteScreen.tsx`, `components/deletion/*.tsx`
- **10b — Leads, jobs, consultations detail:** `app/(app)/leads/[userId]/page.tsx`, `app/(app)/jobs/[id]/page.tsx`, `app/(app)/jobs/new/page.tsx`, `components/leads/*.tsx` (except `LeadStatusBadge.tsx`), `components/jobs/{JobEmailHistory,JobStepList,NewJobForm}.tsx`, `components/consultations/ConsultationCard.tsx`, `app/(app)/consultations/error.tsx`
- **10c — Dashboard, tools, login:** `app/(app)/dashboard/page.tsx`, `components/dashboard/*.tsx`, `app/(app)/pdf-generator/page.tsx`, `app/(app)/tracker/page.tsx`, `app/(auth)/login/page.tsx`

**Rules (apply to every file in the group):**

1. **Page header.** Each `page.tsx` in `(app)` gets `<PageHeader icon={…} title={…} breadcrumb={…} actions={…} />` as its first child, replacing its own `<h2>` title block (move the subtitle text into `actions` as `<span className="text-xs text-fg-tertiary">…</span>` when there is one, and move its primary buttons into `actions`). If the root element is not a fragment, wrap: `<> <PageHeader … /> <div className="…old root classes minus max-w/space wrappers kept…"> … </div> </>`. Breadcrumbs: `cases/[id]` → `[{ label: 'Cases', href: '/cases' }]`, title = client name; `cases/new` → `Cases › New case`; `cases/[id]/filing/[formId]` and `cases/[id]/pdf/[formId]` → `Cases › <client> ›` + form type; `clients/[id]` → `Clients › <name>`; `clients/[id]/edit` → `Clients › <name> › Edit`; `clients/new` → `Clients › New client`; `leads/[userId]` → `Leads › <name>`; `jobs/[id]` → `Jobs › <description>`; `jobs/new` → `Jobs › New job`. Icons: Cases `FolderOpen`, Clients `Users`, Leads `TrendingUp`, Jobs `BriefcaseBusiness`, Dashboard `LayoutDashboard`, PDF Generator `FileText`, USCIS Tracker `ScanSearch`. `cases/[id]/pdf/[formId]` has `min-h-screen` on its root: drop it (the layout scrolls now).
2. **Buttons.** Any `<Link>`/`<button>` styled as a button (gradient, `bg-[#…]` fill, or bordered pill) becomes `<Button asChild size="sm">` (primary), `<Button asChild variant="outline" size="sm">` (secondary) or `<Button variant="destructive" size="sm">` (delete). Keep `type`, `onClick`, `disabled`, `form` and `formAction` exactly as they were. Text links stay links with `className="text-primary hover:underline"`.
3. **Status/tag pills** → `<Chip tone="…">`. Case status → `<CaseStatusChip status={…} />`; job status → `<JobStatusBadge />`; lead status → `<LeadStatusBadge />`.
4. **Cards.** `bg-white rounded-xl … style={{ boxShadow: … }}` → `rounded-lg border border-line bg-background` (drop the `style`). `card-shadow` / `card-shadow-hover` classes → the same border classes.
5. **Icons.** Every `<span className="material-symbols-outlined …">name</span>` → the Lucide component below, `className="size-4"` (or `size-3.5` where the old one was `text-sm`, `size-8` for empty-state art), `aria-hidden`, and `strokeWidth={1.6}` when decorative. Keep any colour class through the colour table.

| Material | Lucide | Material | Lucide | Material | Lucide |
|---|---|---|---|---|---|
| add | Plus | add_circle | CirclePlus | analytics | ChartColumn |
| arrow_back | ArrowLeft | arrow_forward | ArrowRight | arrow_outward | ArrowUpRight |
| auto_awesome | Sparkles | badge | BadgeCheck | check_circle | CircleCheck |
| chevron_right | ChevronRight | create_new_folder | FolderPlus | delete | Trash2 |
| description | FileText | done | Check | download | Download |
| edit | Pencil | error | CircleAlert | expand_more | ChevronDown |
| folder_open | FolderOpen | group | Users | history | History |
| inbox | Inbox | logout | LogOut | notifications | Bell |
| pending_actions | Clock | person | User | person_add | UserPlus |
| picture_as_pdf | FileText | priority_high | CircleAlert | radio_button_unchecked | Circle |
| save | Save | search | Search | share | Share2 |
| shield_person | ShieldCheck | support_agent | Headset | sync | RefreshCw |
| task_alt | CircleCheckBig | trending_up | TrendingUp | upload | Upload |
| verified | BadgeCheck | visibility | Eye | visibility_off | EyeOff |
| warning | TriangleAlert | work | BriefcaseBusiness | | |

6. **Colours.** Replace hard-coded and dead Material classes (the Material `--color-*` variables were never in `@theme`, so classes like `text-on-surface` generate **no CSS today**; this sweep is what finally colours those pages):

| Old | New |
|---|---|
| `#3AAFB9` / `#3aafb9` (text, `style.color`) | `text-brand` |
| `#3AAFB9` (bg, `style.backgroundColor`) | `bg-brand` |
| `#006970`, `text-[#006970]` | `text-primary` |
| `linear-gradient(135deg, #006970 0%, #3AAFB9 100%)` | use `<Button>` (rule 2) |
| `bg-[rgba(58,175,185,0.1)]`, `bg-[rgba(58,175,185,0.12)]`, `bg-primary/10`, `bg-primary/5` | `bg-brand-soft` |
| `text-slate-800`, `text-slate-700`, `text-on-surface`, `text-on-background` | `text-fg` |
| `text-slate-600`, `text-slate-500`, `text-on-surface-variant`, `text-tertiary` | `text-fg-secondary` |
| `text-slate-400`, `text-outline` | `text-fg-tertiary` |
| `text-slate-200`, `text-slate-300` | `text-fg-light` |
| `bg-white`, `bg-surface-container-lowest`, `bg-surface` | `bg-background` |
| `bg-[#f7f9ff]`, `bg-[#f1f4f9]`, `bg-surface-container-low`, `bg-surface-container`, `bg-surface-container-high*` | `bg-surface-secondary` (or `bg-hover` on `hover:`) |
| `border-[#ebeef3]`, `border-[#f1f4f9]`, `border-[#bcc9ca]/…`, `border-outline-variant/…`, `divide-[#f1f4f9]` | `border-line` / `divide-line-light` |
| `text-primary-container`, `border-primary-container`, `bg-primary-container`, `ring-primary-container` | `text-brand`, `border-brand`, `bg-brand`, `ring-ring` |
| `text-error`, `bg-error`, `bg-error-container*`, `text-on-error-container` | `text-destructive`, `bg-destructive`, `bg-danger-soft`, `text-destructive` |
| `bg-secondary-container`, `text-on-secondary-container` | `bg-brand-soft`, `text-primary` |
| `focus:ring-2` + `style={{ '--tw-ring-color': '#3AAFB9' }}` | `focus-visible:ring-2 focus-visible:ring-ring` (drop the style) |
| `text-[10px] font-bold uppercase tracking-widest` (labels) | `text-xs text-fg-tertiary` |
| `text-2xl font-semibold` page titles | removed (rule 1) |

Green/amber/red/blue Tailwind palette classes used for meaning (`text-green-600`, `bg-amber-50`…) may stay where no chip fits; prefer `Chip` tones.

7. **Form inputs** in `ClientForm`, `NewJobForm`, `cases/new`, `ReceiptNumberForm`, `ClientLookup`, login: give `<input>`, `<select>`, `<textarea>` the classes `h-8 rounded-md border border-line bg-background px-2.5 text-sm text-fg outline-none placeholder:text-fg-tertiary focus-visible:border-brand focus-visible:ring-2 focus-visible:ring-ring/30` (textarea: drop `h-8`, add `py-2`). Do not swap them for shadcn `Input` (keeps `name`/`defaultValue`/`register` wiring exactly as is). Labels: `text-xs font-medium text-fg-secondary`.

**Steps (repeat per group 10a, 10b, 10c):**

- [ ] **Step 1: Apply rules 1–7 to every file of the group.**

- [ ] **Step 2: Check the group is clean**

```bash
cd "/Users/anhnguyen/Obsidian/Business planning/apps/internal_app"
# pick the line for the group you just did:
FILES=$(ls "src/app/(app)/cases/[id]/page.tsx" "src/app/(app)/cases/[id]/filing/[formId]/page.tsx" "src/app/(app)/cases/[id]/pdf/[formId]/page.tsx" "src/app/(app)/cases/new/page.tsx" "src/app/(app)/clients/[id]/page.tsx" "src/app/(app)/clients/[id]/edit/page.tsx" "src/app/(app)/clients/new/page.tsx" src/components/cases/*.tsx src/components/clients/*.tsx src/components/filing/CopyPasteScreen.tsx src/components/deletion/*.tsx)   # 10a
FILES=$(ls "src/app/(app)/leads/[userId]/page.tsx" "src/app/(app)/jobs/[id]/page.tsx" "src/app/(app)/jobs/new/page.tsx" src/components/leads/*.tsx src/components/jobs/*.tsx src/components/consultations/ConsultationCard.tsx "src/app/(app)/consultations/error.tsx")   # 10b
FILES=$(ls "src/app/(app)/dashboard/page.tsx" src/components/dashboard/*.tsx "src/app/(app)/pdf-generator/page.tsx" "src/app/(app)/tracker/page.tsx" "src/app/(auth)/login/page.tsx")   # 10c
printf "%s\n" "$FILES" | while IFS= read -r f; do grep -nHE "material-symbols|linear-gradient|#3AAFB9|#3aafb9|#006970|boxShadow|text-on-|surface-container|primary-container|outline-variant|text-tertiary|bg-error|error-container|slate-[0-9]" "$f"; done
```

Expected: no output.

- [ ] **Step 3: Gates**

```bash
cd "/Users/anhnguyen/Obsidian/Business planning"
pnpm --filter internal_app type-check
pnpm --filter internal_app test
cd apps/internal_app && npx eslint . | tail -1
```

Expected: green; total problems ≤ the previous task's count.

- [ ] **Step 4: Look at it** (needs a staff login; see Task 12 Step 1 for starting the dev server). Open every page of the group at 1440px; nothing overlaps, every button still does what it did (open a case, change status, save a client form with no changes, open a lead, open a job).

- [ ] **Step 5: Commit**

```bash
cd "/Users/anhnguyen/Obsidian/Business planning"
git add apps/internal_app/src
git commit -m "style(internal_app): Twenty tokens on <group> pages

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

with `<group>` = `case and client`, then `lead, job and consultation`, then `dashboard, tools and login`.

---

### Task 11: Drop Material Symbols and the legacy tokens

**Files:**
- Modify: `apps/internal_app/src/app/layout.tsx` (remove the Material `<link>` and the empty `<head>`)
- Modify: `apps/internal_app/src/app/globals.css` (remove the Material `:root` block, `.sidebar-active-item`, `.card-shadow*`, `.status-pillar` if unused; update scrollbar colours)

- [ ] **Step 1: Prove nothing still uses them**

```bash
cd "/Users/anhnguyen/Obsidian/Business planning/apps/internal_app"
grep -rnE "material-symbols|sidebar-active-item|card-shadow|status-pillar|linear-gradient|#3AAFB9|#3aafb9|#006970" src --include=*.tsx --include=*.ts
grep -rnoE "(text|bg|border|ring|divide)-(on-[a-z-]+|surface[a-z-]*|primary-container|outline[a-z-]*|tertiary|error[a-z-]*|secondary-container|inverse[a-z-]*)" src
```

Expected: no output. If anything prints, fix it with the Task 10 rules first (it is a missed file).

- [ ] **Step 2: Edit `src/app/layout.tsx`** — delete the whole `<head>…</head>` element (it only held the Material Symbols link).

- [ ] **Step 3: Edit `src/app/globals.css`**

In `@layer base`, delete the entire `:root { --color-surface-container-high: … --color-sidebar: #0f172a; }` block. Change the body rule to:

```css
  body {
    font-family: var(--font-sans);
    background-color: var(--background);
    color: var(--foreground);
    -webkit-font-smoothing: antialiased;
    -moz-osx-font-smoothing: grayscale;
  }
```

Change the scrollbar colours to `track: transparent`, `thumb: #d6d6d6`, `thumb:hover: #b3b3b3`. Delete the whole `@layer utilities { … }` block if Step 1 showed none of its classes in use.

- [ ] **Step 4: Gates + build**

```bash
cd "/Users/anhnguyen/Obsidian/Business planning"
pnpm --filter internal_app type-check
pnpm --filter internal_app test
cd apps/internal_app && npx eslint . | tail -1
cd "/Users/anhnguyen/Obsidian/Business planning" && pnpm --filter internal_app build
grep -rn "fonts.googleapis" apps/internal_app/src apps/internal_app/next.config.ts
```

Expected: green; build green; the last grep prints nothing. (`next.config.ts` CSP never listed Google Fonts, so there is nothing to remove there; `__tests__/next-config-headers.test.ts` stays green.)

- [ ] **Step 5: Commit**

```bash
cd "/Users/anhnguyen/Obsidian/Business planning"
git add apps/internal_app/src/app/layout.tsx apps/internal_app/src/app/globals.css
git commit -m "chore(internal_app): drop Material Symbols and legacy Material tokens

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 12: Visual check, ROADMAP, owner smoke test, merge

- [ ] **Step 1: Start the dev server** with the `internal_app` entry of `.claude/launch.json` (port 3300) through the preview tool, open `http://localhost:3300/login`, and ask the owner to sign in in the browser pane (never type credentials yourself).

- [ ] **Step 2: Screenshot every route at 1440×900 and 1024×768:** `/dashboard`, `/notifications`, `/cases`, `/cases?status=submitted`, one `/cases/<id>`, `/cases/new`, `/clients`, `/clients?q=<a real surname>`, one `/clients/<id>`, `/clients/new`, `/jobs`, `/jobs?service=business`, one `/jobs/<id>`, `/leads`, `/leads?status=hot`, one `/leads/<id>`, `/consultations` (all three tabs), `/deletion-requests`, `/pdf-generator`, `/tracker`. Check: active sidebar item matches; nothing overflows; long names truncate (Review Focus 5); console has no errors (`read_console_messages` with `onlyErrors`).

- [ ] **Step 3: Interactions:** collapse the sidebar (button and ⌘B), reload → stays collapsed; expand; open each ViewBar dropdown and pick an option (URL changes, list updates); Leads search keeps `status` (Review Focus 4); Filter menu on Jobs and (as admin) Leads; sidebar search Enter → `/clients?q=…`; user menu → Sign out → lands on `/login`.

- [ ] **Step 4: Staff view.** If the owner has a staff test account, sign in with it and confirm Jobs and Admin are absent from the sidebar and `/jobs` still redirects (proxy). If not, say so in the hand-off; the unit test covers the menu and the proxy rule is unchanged.

- [ ] **Step 5: Tick the ROADMAP** — in `docs/ROADMAP.md`, add under the Internal App section:

```markdown
- [x] Internal App UI refresh, Part 1/5 (Twenty style, teal accent, shadcn/ui): light collapsible sidebar, PageHeader, ViewBar + DataTable on Cases/Clients/Leads/Jobs, Twenty tokens on every page, Material Symbols removed (specs/2026-12-03-internal-app-ui-refresh-design.md)
- [ ] Internal App Part 2/5: EB-3 section (table + Kanban by stage, record page with Timeline, priority date vs Visa Bulletin)
- [ ] Internal App Part 3/5: saved views, bulk select, inline edit, favorites
- [ ] Internal App Part 4/5: tasks + notes
- [ ] Internal App Part 5/5: side panel + Cmd+K
```

```bash
cd "/Users/anhnguyen/Obsidian/Business planning"
git add docs/ROADMAP.md
git commit -m "docs: tick internal app UI refresh (part 1/5) in ROADMAP

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

- [ ] **Step 6: Owner smoke test** (owner does it, on the dev server or a Vercel preview): sign in; click every sidebar item; filter Cases and Jobs; search Clients and Leads; open a case, change its status and change it back; create a test client, then delete it through the normal deletion flow; sign out.

- [ ] **Step 7: Merge only on the owner's yes**

```bash
cd "/Users/anhnguyen/Obsidian/Business planning"
git switch main
git merge --ff-only feat/internal-app-ui-refresh
git push origin main
git branch -d feat/internal-app-ui-refresh
```

Vercel deploys `app.mannaos.com` from `main`. After the push, check the production login page loads and the owner signs in once.
