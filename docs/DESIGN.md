---
version: 1.0
name: FORGE — Studio Midnight
summary: A dark, warm-lit hardware showroom you can build in. Graphite surfaces, one amber action colour, large readable Ukrainian type, and a photographic 3D studio where every part is recognisable by its real specification.
colors:
  canvas: "#14161b"
  surface-elevated: "#232731"
  surface: "#2a2f3a"
  surface-hover: "#343a47"
  hairline: "rgba(255,255,255,0.12)"
  hairline-strong: "rgba(255,255,255,0.24)"
  ink: "#f2f4f7"
  body: "#c5cad4"
  mute: "#aeb4c0"
  accent: "#f5a524"
  accent-hover: "#ffb84a"
  on-accent: "#14161b"
  accent-soft: "rgba(245,165,36,0.14)"
  accent-border: "rgba(245,165,36,0.55)"
  status-pass: "#34d399"
  status-warning: "#fbbf24"
  status-conflict: "#f87171"
  status-unknown: "#94a3b8"
typography:
  display: "Manrope 700/800"
  body: "Inter 400/500/600"
  mono: "JetBrains Mono (prices, specs, part numbers)"
  scale-px: [12, 13, 14, 15, 16, 18, 22, 28, 44]
rounded:
  xs: 6px     # tags, keycaps, small chips
  control: 12px  # buttons, inputs, list rows
  panel: 20px    # panels, dialogs, cards
  pill: 9999px
spacing-base: 4px
motion:
  ease: "cubic-bezier(0.22, 1, 0.36, 1)"
  micro: 150ms
  ui: 200-250ms
  scene: 540-760ms
---

# FORGE design system — Studio Midnight

Single source of truth for everyone working on FORGE's look (Claude, Codex, both Antigravity sessions). If code and this file disagree, raise it in the issue. Don't silently pick one.

Format follows the DESIGN.md files in [awesome-design-md](https://github.com/VoltAgent/awesome-design-md) (local copy: `~/design-refs/awesome-design-md/design-md/`). We take their **level of rigour**, not anyone's brand: no logos, colours or signature motifs of another company.

## Overview

FORGE should feel like a **premium hardware showroom at night that is also a precise tool**. The 3D studio is the hero, in the same way real product UI is the hero on Raycast's site and studio renders are the hero on DJI's. The interface chrome stays quiet around it: graphite surfaces, hairline borders, generous but tight spacing, large readable type.

Colour is used almost only for **action and state**:
- **Amber** (`accent`) is the single action colour: the primary button, the «Далі» guide, the selected slot, the focus ring.
- **Status colours** appear only on compatibility results, never as decoration.

Key characteristics:
- **One dark mode.** No light theme. Depth comes from the surface ladder `canvas → surface-elevated → surface → surface-hover`, not from heavy shadows.
- **One action colour.** Every primary action is solid amber with `on-accent` text. Secondary actions are outline or ghost. There is never more than one amber button per panel.
- **Readable first.** Body text is 16 px and the minimum is 12 px. All labels are in Ukrainian, and nothing is ever communicated by colour alone.
- **Every part is recognisable.** A 240 AIO looks like a 240, the GPU shows its model name on the edge, and the CPU lid matches its socket. Detail comes from real specs in the catalog, not from decoration.
- **Motion explains, never performs.** Parts travel to their mounts, the camera eases to a view and hands control back, and everything has a reduced-motion equivalent.

## Colors

### Surfaces

| Token | Value | Use |
|---|---|---|
| `canvas` | #14161B | App background, under the spotlight gradient |
| `surface-elevated` | #232731 | Panels, top bar, dock |
| `surface` | #2A2F3A | Cards, rows and inputs inside panels |
| `surface-hover` | #343A47 | Hover and pressed state of rows and cards |
| `hairline` / `hairline-strong` | 12% / 24% white | Card edges / dividers and focused input edges |

### Text
- `ink` #F2F4F7 is for headings and key values.
- `body` #C5CAD4 is for normal text.
- `mute` #AEB4C0 is for captions and metadata.

Never use pure white or pure grey text on canvas below `mute`. All pairs must keep AA contrast.

### Accent
- `accent` #F5A524 / `accent-hover` #FFB84A / `on-accent` #14161B are for the primary action, the selected slot and the focus ring.
- `accent-soft` and `accent-border` are for the selected-row fill and edge.
- In 3D the accent marks **selection only**. Part materials must stay recognisable under it.

### Semantic (compatibility only)
- `status-pass`, `status-warning`, `status-conflict` and `status-unknown` always come with an icon **and** a text label: «Сумісно», «Попередження», «Конфлікт», «Невідомо».

## Typography

- **Display: Manrope** 700/800 for h1–h3, the wordmark and big numbers (the total price).
- **Body: Inter** 400/500/600.
- **Mono: JetBrains Mono** for prices, specs and part numbers. Always use tabular numbers for prices.

Scale (px), the only allowed sizes:

| Size | Use |
|---|---|
| 12 | Kicker and eyebrow (uppercase, +0.08em) and tiny badges |
| 13 | Captions, metadata, table secondary |
| 14 | Dense lists, dock labels, secondary buttons |
| 15 | Buttons, inputs, list primary |
| 16 | Body default |
| 18 | Panel titles, the selected component name |
| 22 | Section headings, the total price |
| 28 | Screen titles |
| 44 | Intro wordmark only |

Headings use tracking −0.01 to −0.02em, and body text 0. Half-pixel sizes (12.5, 13.5, 14.5, 15.5, 16.5) are **not allowed** (see Known gaps).

## Layout

- **Spacing.** 4 px base; allowed steps are 4, 8, 12, 16, 20, 24, 32, 48. Padding inside panels is 16–20 px, inside cards 12–16 px.
- **Studio.** Left panel 300 px (332 at ≥1280), the 3D viewport in the centre, the inspector on the right, the dock at the bottom.
- **Workspace.** Sidebar with the catalog, a build panel and diagnostics.
- **Minimum window 1120 px.** At that width nothing is clipped or overlapping. Secondary labels may collapse to icons with tooltips; primary ones never do.

## Elevation & Depth

| Level | Treatment | Use |
|---|---|---|
| 0 | Flat on `canvas` | Viewport background, page body |
| 1 | `surface-elevated` + 1px `hairline` + `surface-shadow` (inset top highlight) | Panels, top bar, dock |
| 2 | `surface` inside a level-1 panel | Cards, rows, inputs |
| 3 | `--panel-shadow` (large soft drop shadow) | Dialogs, menus and popovers only |

Depth on the chrome comes from the surface ladder and the 1px inset highlight. Drop shadows are only for things that float above the app.

## Shapes

| Token | Radius | Use |
|---|---|---|
| `xs` | 6px | Tags, keycaps, status badges |
| `control` | 12px | Buttons, inputs, rows, small cards |
| `panel` | 20px | Panels, dialogs, large cards |
| `pill` | full | Toggles, segmented controls, the intro button |

No other radii (see Known gaps).

## Components

### Buttons
| Type | Look |
|---|---|
| Primary | Solid `accent`, `on-accent` text, 15 px / 600, min-height 40, radius `control`, hover `accent-hover` |
| Secondary | `surface`, 1px `hairline-strong`, `ink` text |
| Ghost | No fill, `body` text, `surface-hover` on hover |
| Destructive | Ghost with `status-conflict` text, plus a confirmation step |

Each panel has at most one primary button. Icon-only buttons always get a tooltip and an `aria-label`.

### Slot rows (build list)
- A row shows the category kicker, the part name (2 lines max, clamp), the price in mono and a status icon.
- Selected: `accent-soft` fill + `accent-border` edge.
- Empty slot: dashed `hairline-strong` + «Обрати …». The next empty slot is offered by the amber «Далі: {slot}» button.

### Inputs and forms
- Inputs are 40 px high, `surface` fill, `control` radius, with a `hairline-strong` edge on focus plus the amber focus ring.
- The label sits above the field and the error sits below it, in `status-conflict` with an icon. Never use a placeholder in place of a label.

### Dialogs and menus
- Dialogs: level 3, radius `panel`, a title at 18 px, actions bottom-right (primary last). Esc and an outside click close them, except while there are unsaved changes.
- Menus (the «Ще» menu): `role="menu"`, keyboard arrows, 14–15 px items.

### Compatibility results
A badge holds an icon + label + one-line reason («Сокет AM5 ≠ LGA1700»). The details expand inline. The conflict count shows in the top bar.

### Empty, loading and error states
- Every list and panel has all three states.
- Loading uses a skeleton in `surface`, never a spinner on its own.
- An error gives a reason and an action («Спробувати знову»).

## Motion

| Tier | Duration | Use |
|---|---|---|
| Micro | 150 ms | Hover, press, toggle |
| UI | 200–250 ms | Panel and dialog enter or exit, tab switch, toast |
| Scene | 540–760 ms (see `studioMotion.ts`) | Part install, «Розбір», camera moves |

- Easing is `--ease-editorial` everywhere in the UI. Opacity + transform only. Never animate layout properties.
- Interaction is never blocked: the user can interrupt a camera move with the mouse at any moment, and the intro is skippable by click, Space or Esc.
- **Reduced motion** jumps to the end state immediately and keeps every action available.
- No new animation libraries: CSS for the UI, Three.js for the scene.

## 3D Studio

- **Stage.** Photographic graphite cyclorama, a soft contact shadow and a faint floor reflection. The background stays calm while the PC rotates.
- **Light.** A soft key from the top and side shows the case edges and metal texture. A warm rim (#FFE4BD) separates the black case from the background. Watch for blown highlights near the RAM.
- **Materials.** Steel, plastic, copper, PCB and glass must read as different under the same light. Selection tints, it never repaints.
- **Parts from specs** (`modelSpec.ts`): AIO size and fans, cooler height, RAM sticks and height, GPU fans and length, CPU lid by socket, PSU depth by wattage, NVMe vs SATA.
- **Labels** (`labelMaterial`):
  - real model names, auto-fit;
  - they face outward and float slightly above the surface;
  - a short name on a narrow edge, the full specs in the inspector.
- **Performance.**
  - Ultra by default, with no user quality selector. Automatic fallback (shadows, reflection, post-processing) applies only when FPS drops on weak hardware.
  - Target 60 FPS on an RTX 2070.
  - Mesh budget below 85 per test scene (`scene3dBatching.test.ts`). Raise it only with a measurement in the PR.

## Do's and Don'ts

### Do
- Put the 3D build at the centre of every studio screenshot. The UI frames it.
- Use amber only for the next action, the current selection and focus.
- Pair every status colour with an icon and words.
- Use mono and tabular numbers for every price and spec number.
- Check every change in the real Electron window with the local API, same build, same camera, at 1120 and 1440 px, before and after.

### Don't
- Don't add a second accent colour, gradients on chrome, glows or neon RGB «gaming» effects.
- Don't use any font size or radius outside the scales above.
- Don't hide primary actions behind icons only, and don't put the action people use most into the «Ще» menu.
- Don't load anything from the network: fonts, textures and images all ship locally (offline release), with their origin recorded in `assets/PROVENANCE.md`.
- Don't copy another brand's logo, colours or signature motifs from the reference DESIGN.md files.

## Iteration guide (for agents)

1. Read this file and `docs/design/issue-107/quality-bar.md` before starting.
2. Run skills in this order:
   - `impeccable` critique for the audit;
   - `ui-ux-pro-max` for UX, form and type rules;
   - `design-taste-frontend` anti-slop rules and gate, without landing-page patterns;
   - `web-design-guidelines` as the review checklist.
3. For the level of polish, study these reference DESIGN.md files:
   - `raycast`, `linear.app`, `superhuman`, `warp` — dark tool chrome, surface ladders, density;
   - `apple`, `dji`, `nvidia` — product-as-hero presentation and restraint.
   Borrow principles, not identity.
4. Use only the tokens above. If something you need is missing, propose a token in the issue instead of hard-coding it.
5. Deliver before/after screenshots in `docs/design/<issue>/` with every PR.

## Known gaps (to fix during polish)

- **Type scale drift.** The components use 12 different sizes, including 12.5, 13.5, 14.5, 15.5 and 16.5 px (counts at `9d80760`: 13 px ×75, 14 ×58, 15 ×55, 13.5 ×41, 12.5 ×24, 14.5 ×18). Map half-pixel sizes to the scale: 12.5→13, 13.5→14, 14.5→15, 15.5→16, 16.5→16 or 18.
- **Radius drift.** Hard-coded 4, 5, 6, 7 and 8 px (8 px ×40, 6 px ×15) exist next to the 12/20 tokens. Map 4–7 → `xs` 6 and 8 → `control` 12, or confirm 8 as a new `sm` token in the issue first.
- **Old brief.** The previous version of this file (Obsidian palette, electric blue #7699FF) is obsolete. Studio Midnight replaced it in PR #107.
