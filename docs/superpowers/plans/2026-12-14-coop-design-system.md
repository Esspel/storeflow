# Coop Design System (CDS) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Implementera CDS ID26 i StoreFlow utan npm-paket: vendored `--cds-*`-tokens, lokala ID26-typsnitt, och alla befintliga `src/components/ui/*` omstylade till CDS-varianter med oförändrade API:er.

**Architecture:** CDS `@coop/*`-paket kan inte installeras (Azure-feed otillgänglig), så tokens vendored från `coop-theme.css` (Storybook-resolvide värden, build 68cd5dff) till `src/cds-tokens.css`. Typsnitt lokalt i `public/fonts/` (Variable + statiska fallback). Befintliga Radix/shadcn-komponenter behåller props/API:er (100+ anropare orörda) men renderas med CDS-semantiska tokens via Tailwind `@theme`-mappning + minimala klassändringar.

**Tech Stack:** TanStack Start, React 19, Tailwind CSS v4, Radix (befintligt), Vitest.

**Spec:** Godkänd design i chatten 2026-12-14: ID26-ljus standard, mörkt via `html.theme-dark`, alla UI-komponenter.

## Global Constraints

- Inga nya npm-beroenden. CDS-värden endast från `designsystem.coop.se` / Storybook / lokala filer.
- Svenska för svar/commit-meddelanden; tekniska termer på engelska.
- Befintliga `--coop-*`-variabler och `bg-coop-*`-klasser lämnas för back-compat (routes använder dem direkt).
- Ingen worktree. Ändringar direkt i `main`.
- `npx tsc --noEmit` (kända baslinjefel lämnas) + `npm run lint` + `npm test` + `npm run build` före commit.

## Review Focus

- Tokennamn som inte finns i vendored CSS → tyst transparent/svart. Verifiera varje `--cds-*` mot `src/cds-tokens.css`.
- Radix `data-[state]`-selektorers oförändrade beteende vid klassomskrivning.
- `bg-coop-svart/80` i dialoger: klassen finns inte i Tailwind-temat idag (död klass) — måste ersättas av CDS backdrop-token.
- Appen har inget mörkt läge idag (`/* dark mode disabled - Coop colors fixed */`); `theme-dark` får inte aktiveras av misstag.
- Typsnittsfil i `public/fonts/` måste refereras med korrekt URL; Variable-fonten är .ttf (ingen woff2 i källan).

---

### Task 1: CDS-tokens + fonts vendored

**Files:**
- Create: `src/cds-tokens.css` (383 ID26-ljus + 383 mörka `--cds-*`, extraherade ur coop-theme.css)
- Create: `public/fonts/{CoopSansVariableVF.ttf,CoopSans-Regular.woff2,CoopSans-Bold.woff,CoopSans-Medium.woff2,CoopSans-Black.woff2,CoopSansPrice-Black.woff2,CoopMarker-Regular.woff2,CoopMarker-Bold.woff}`
- Modify: `src/lib/fonts.ts` — lägg till lokal `Coop Sans Variable` (@font-face, `public/fonts/CoopSansVariableVF.ttf`), behåll Supabase-statiska.
- Test: manuell — bygg + kontrollera att CSS innehåller `--cds-semantic-color-background-canvas: #fbf8f4`.

- [ ] **Step 1:** Verifiera tokens: `grep -c -- "--cds-" src/cds-tokens.css` → 766.
- [ ] **Step 2:** Lägg till Variable @font-face i `initializeFonts()` med lokal URL `/fonts/CoopSansVariableVF.ttf`.
- [ ] **Step 3:** Kör `npm run build` — lyckas (kräver .env, finns).

### Task 2: styles.css — CDS @theme-mappning

**Files:**
- Modify: `src/styles.css`
  - `@import "./cds-tokens.css";` efter tailwind/tw-animate.
  - `@theme`: --color-* → `var(--cds-semantic-*)`: background=canvas, foreground=text-primary, card/popover=elevated/sheet + text-primary, primary=interactive-primary-background, primary-foreground=interactive-primary-text, secondary=interactive-secondary-background, secondary-foreground=interactive-secondary-text, muted=background-subtle, muted-foreground=text-secondary, accent=background-subtle, accent-foreground=text-primary, border=stroke-subtle (divider där relevant), input=interactive-control-stroke, ring=stroke-highlight, destructive=interactive-destructive-background, destructive-foreground=interactive-destructive-text, --text-*? nej. Behålla --color-success/warning/info → feedback-tokens: success=background-feedback-success mappat mot text-on-success (används som textfärg i Badge/Alert; bakgrunds-subtle behålls via befintliga --success-soft).
  - --radius-lg/md → CDS: lg=24px, md=16px, sm=12px (via `--cds-border-radius-*` i @theme).
  - Typografi-klasser: `coop-font-display/heading/heading-sm/emphasis/body` → motsvarande `--cds-semantic-typography-*-*`-tokens (familj, vikt, storlek, line-height, letter-spacing). `coop-font-price-num*` → pricing-tokens. `coop-font-marker*` → accent-tokens (Marker, rotation via separat klass om behövs).
  - Global font-family: `var(--cds-semantic-typography-body-font-family), 'Coop Sans Variable', 'Coop Sans', system-ui, sans-serif` (ersätter hårdkodat Coop Sans).
  - Behåll alla befintliga `--coop-*` + `bg-coop-*`/`text-coop-*`/`border-coop-*` (back-compat, routes).
  - Dark: behåll befintliga shadcn-variabler i `:root` men peka om dem till CDS; lägg inte till `.dark`-aktivering (appen är ljus-only).

- [ ] **Step 1:** Skriv om `@theme`-blocket + typografi-sektionen.
- [ ] **Step 2:** `npm run build` + `npx tsc --noEmit` (baslinje) + `npm run lint`.

### Task 3: Kärnkomponenter till CDS-utseende

**Files (modify, API oförändrat):**
- `src/components/ui/button.tsx` — varianter: default→CDS primary (interactive-primary-*), destructive→CDS destructive, outline→CDS outlined, secondary→CDS secondary, ghost→CDS subtle, link→text-highlight+underline. Radie: `--cds-border-radius-xsm` (8px) default, focus ring 2px stroke-highlight. Hover/pressed: inre overlay `shadow-[inset_0_0_0_999px_rgb(0_0_0/0.1)]` / 0.2 (CDS interaction-state). Behåll sizes + touch-target.
- `src/components/ui/input.tsx` + `textarea.tsx` — CDS control: elevated/control-background, `border-interactive-control-stroke`, radie xsm, min-h 40px (sizing-md), focus 2px highlight-outline.
- `src/components/ui/badge.tsx` — pill (full-radius), feedback-brand-färger per variant: default=brand-primary på vit text, secondary=background-subtle+text-secondary+stroke-strong, destructive=destructive på vit, outline=transparent+stroke-strong+text-primary. Font body sm, padding spacing-2xsm/sm.
- `src/components/ui/card.tsx` — elevated bg, border stroke-subtle, radie md (16px), text-primary. Title → header-token (md/bold), Description → body sm text-secondary.
- `src/components/ui/label.tsx` — body font, text-primary, vikt 600 (body-bold).
- `src/components/ui/progress.tsx` — spår background-subtle, fyll brand-primary, radie full.

- [ ] **Step 1:** Skriv om klasserna ovan.
- [ ] **Step 2:** `npx tsc --noEmit` + `npm run lint` + `npm test`.

### Task 4: Övriga komponenter till CDS-utseende

**Files (modify, API oförändrat):**
- `checkbox.tsx` — CDS control: oscheckad elevated + control-stroke, checkad selection-on + indicator-on, radie 2xsm.
- `switch.tsx` — spår: checked selection-on / unchecked control-background-selection-off, tumme elevated.
- `tabs.tsx` — lista: background-subtle pillradie full; trigger aktiv: elevated+text-primary+shadow-sm.
- `dialog.tsx` + `alert-dialog.tsx` — overlay: `bg-[var(--cds-semantic-color-background-backdrop)]` (ersätter död `bg-coop-svart/80`); content: sheet-bg, radie lg (mobil: topp-radie lg), border stroke-subtle; titel header-md/bold, beskrivning body-sm text-secondary.
- `select.tsx` — trigger som Input (control), content elevated radie sm + border, item fokus background-subtle.
- `popover.tsx`, `dropdown-menu.tsx` — elevated/sheet, radie sm, border stroke-subtle, item-hover background-subtle. Dropdown shortcut: text-secondary tabular.
- `alert.tsx` — default: neutral (canvas+border-neutral+text-primary), destructive: critical/destructive feedback-färger.
- `skeleton.tsx` — background-subtle (i stället för primary/10).
- `sonner.tsx` — toast elevated, border stroke-subtle, action primary.
- `skip-link.tsx` — primary-token (redan via --color-primary-mappning; verifiera).
- `table.tsx` — border stroke-subtle/divider, hover background-subtle, header text-secondary body-sm bold.
- `chart.tsx` — endast tokenbyten i tooltip/legend-bakgrund (elevated/border).

- [ ] **Step 1:** Skriv om klasserna ovan.
- [ ] **Step 2:** `npx tsc --noEmit` + `npm run lint` + `npm test` + `npm run build`.

### Task 5: Verifiering

- [ ] **Step 1:** `npm run build && npm test && npm run lint && npx tsc --noEmit` — jämför med baslinje (kända fel i MEMORY lämnas).
- [ ] **Step 2:** `git diff --stat` — kontrollera att inga route-filer ändrats.
- [ ] **Step 3:** Commit på svenska: `feat(design): implementera Coop Design System (CDS ID26) lokalt` + trailers.
