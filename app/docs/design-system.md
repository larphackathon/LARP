# Design system and design plan

Written before the UI code, as DESIGN.md asks. Tokens live in `src/app/globals.css`; components in
`src/components/ui`. The live reference is the `/design-system` page.

## 1. Subject

An evidence-first climate intelligence workspace: judges, researchers, NGOs and citizens check what the data
says about one place and, just as visibly, what kind of data it is and where it came from.

## 2. Palette

| Token | Light | Dark | Why |
| --- | --- | --- | --- |
| Mist `--bg` | `#eef2f0` | `#0f1a20` | Cool grey-green workspace; calmer than white, not "eco green" |
| Ink `--ink` | `#12222b` | `#e5edeb` | Blue-black text, high contrast |
| Fjord `--accent` | `#1d5c75` | `#7cbcd4` | Deep sea blue for anything you can press, focus, or the active page |
| Amber `--warning` | `#93600f` | `#e3b05e` | Reserved for sample data and stale values, so "not real" always looks the same |
| Signal red `--danger` | `#b3261e` | `#f08b82` | Errors only |
| Series pair | `#1f6fc4` / `#c85a1e` | `#338ced` / `#e76624` | Observed vs forecast lines; validated for colour-blind separation (dataviz validator, both modes) |

Data colours (heat, cold, wet) are used only to encode meaning in charts and maps.

## 3. Type

- Instrument Sans: interface and headings. Precise, slightly technical, not a default system font.
- IBM Plex Mono: values, units, codes, coordinates and times, everything a person might copy or compare.
- Scale: 26 page title, 18 section, 15 panel title, 14 body, 13 small, 12 micro, 28 mono for values.
  Compact on purpose: this is a workspace, not a landing page.

## 4. Layout

Left-aligned workspace. Fixed grouped sidebar from 1024 px, drawer below. Sticky header with search, the
live-source count, notices and theme. Every page: heading from the nav registry, then a 12-column grid of panels.

```
┌──────────┬───────────────────────────────────────────────┐
│ Logo     │ [Search…]            [0/3 live sources] 🔔 ☾ │
│ Monitor  ├───────────────────────────────────────────────┤
│  Dash ▌  │ Dashboard                                     │
│  Global  │ Place: none · Last 30 days     [7d][30d][1y]  │
│  Geo     │ ┌ What you are looking at ───────────────────┐│
│ Analyse  │ │● Obs 0 ■ Hist 0 ◐ Mod 0 ◌ Fcst 0 ◇ AI 0 ⊘ 4││
│  Explorer│ └────────────────────────────────────────────┘│
│  Analytic│ ┌ Indicators (one strip, hairline dividers) ─┐│
│ Interpret│ └────────────────────────────────────────────┘│
│  AI      │ ┌ Trend (8 cols) ─────────┐ ┌ Place (4) ────┐ │
│  Insights│ └─────────────────────────┘ └───────────────┘ │
│ Reference│ ┌ Sources (7) ────────────┐ ┌ Observed (5) ─┐ │
└──────────┴───────────────────────────────────────────────┘
```

## 5. The one memorable thing

The evidence ledger and its glyphs. Six shape-coded marks (filled dot observed, square historical, half-filled
modelled, dashed ring forecast, diamond AI interpretation, slashed ring unavailable) appear on every value,
badge, legend and filter, and the dashboard opens by counting them. Honesty about the data is the identity.

## 6. Generic check

| Default I would reach for | Replaced with |
| --- | --- |
| Dark navy dashboard with one neon accent | Light mist workspace; five tokenised themes, dark ones included, each contrast-tested |
| Row of identical floating KPI cards with shadows | One bordered metric strip with hairline dividers; shadows only on overlays |
| Big hero number with gradient | A ledger of what kind of data is on screen |
| Globe or leaf logo | The team's official brand mark (three belts in a Fjord tile), used unmodified from `public/brand/` |
| Inter | Instrument Sans with IBM Plex Mono |
| "Precipitation chart" titles | Titles that state the answer; sample chart titled for what it demonstrates |
| Entrance animations | None. Only hover, focus and state changes move; `prefers-reduced-motion` respected |

## Rules for components

- Spacing on a 4 px grid (4, 8, 12, 16, 20, 24, 32). Radii: panels 6, controls 4, badges 3.
- No raw hex in components: use the Tailwind names mapped from tokens (`bg-surface`, `text-ink-2`, `border-line`).
- Every value shows a `KindBadge`, its unit, and a `SourceAttribution` line. No record, no number.
- Sample content carries `SampleBadge` and the `sample-hatch` pattern. Never present it as an observation.
- Colour is never the only carrier of meaning: glyph shape, line style and text labels go with it.
- Breakpoints: phone below 640, tablet 640 to 1023, desktop 1024 and up, wide 1440 and up. Tested at 360,
  820 and 1440.

## 7. Sachet addendum (Prompt 2, 13 Dec 2026)

Sachet reuses everything above. It adds two things, built under the person's standing instruction to keep
going without stopping for approval (recorded in STATE.md); change them here first if they are not right.

**Risk scale.** Five levels, never averaged, each a four-bar glyph plus words (`RiskBadge`). The bar count
carries the level, so the scale reads in greyscale and for colour-blind readers.

| Level | Label | Glyph | Light | Dark |
| --- | --- | --- | --- | --- |
| `insufficient_data` | Insufficient data | dashed empty frame | `#6b787d` | `#8a989d` |
| `low` | Low concern (never "safe") | 1 bar | `#2b7a68` | `#6cc2ad` |
| `moderate` | Moderate concern | 2 bars | `#8a6a00` | `#d9b23f` |
| `high` | High concern | 3 bars | `#b5521b` | `#ee8a5f` |
| `critical` | Critical concern | 4 bars | `#a3201b` | `#f08b82` |

There is no "normal" or "safe" state. Insufficient data is visibly different from low concern.

**DEMO marking.** Fictional records reuse the amber "not real" treatment of sample data: `DemoBadge`
(flask icon + DEMO), `DemoNote` (hatched band with `DEMO DATA — NOT A VERIFIED REAL-WORLD INCIDENT`) and
`AlertDemoNotice` ("DEMONSTRATION – not an official warning. No messages were sent."), which is required on
every alert surface.

**Other Sachet components** (`src/components/sachet/`): `StatusIndicator` (feed state: healthy, degraded,
stale, unavailable, not checked yet; icon + words), `VerificationBadge` (unverified, under review, verified,
rejected, duplicate) and `Timestamp` (Nepal Time with the UTC value on hover, always with a label such as
Valid, Issued, Reported or Retrieved).

## 7. Themes

Five themes ship, chosen from the palette button in the top bar and remembered in this browser:

| Id | Name | Scheme | Character |
| --- | --- | --- | --- |
| `light` | Premium Light | light | Neutral white and cool grey, Fjord-blue accent. The default. |
| `dark` | Premium Dark | dark | Charcoal (about #0f1113, never pure black) with a bright glacier accent. |
| `midnight` | Midnight | dark | Deep navy with a cyan accent, for dim rooms and projectors. |
| `nature` | Nature | light | Sage and cream surfaces with Terrace green. |

How it works: `src/config/themes.ts` lists the themes and holds the pre-paint script. Each theme's colours live in
`src/app/globals.css` under `[data-theme="<id>"]` and override only what differs from the light or dark base.
`<html>` carries both `data-theme` and `data-scheme` (`light` or `dark`); things that only care about light or dark
(map basemap, logo variant, browser chrome) follow `data-scheme`. Components never use a colour value, only tokens.

To add a theme: add it to `THEMES`, add its token block, run `npm test`. `test/themes.test.ts` fails if any text or
surface pair drops below its WCAG 2.2 AA threshold in that theme.

## 8. Premium redesign (18 Dec 2026)

Presentation only; no data, map, search or AI logic changed. Tokens live in `src/app/globals.css`.

- **Rail.** The sidebar is a dark rail in every theme (`--rail`, `--rail-ink*`, `--rail-active`, `--rail-accent`), with the official on-dark lockup and a faint contour motif. The button at its foot collapses it to icons (official symbol file, labels kept for screen readers and as tooltips); the choice is stored as `sachet.rail.v1`.
- **Glass.** `.glass` and `.glass-strong` (components layer) are for surfaces that float over content: the header, theme and notice menus, toasts, map search results and status, MapLibre controls and popups, and the Saathi panel. They are 62 to 86 percent opaque, fall back to `--surface` without `backdrop-filter`, and turn solid under `prefers-reduced-transparency`. Panels and cards stay solid.
- **Ambient light.** Two soft pools of the theme accent (`--ambient-1`, `--ambient-2`) sit behind the canvas, so the glass has something to frost. The dashboard welcome uses `.hero-contours`, the contour drawing masked in the accent colour.
- **Type and space.** Body 16/24, small 14/20, micro 12/16, h3 16/24, h2 20/28, h1 28/36, value 28/36 mono; navigation 15 px. Spacing on an 8-point grid; radii badge 6, control 10, panel 16; shadows card, raised, overlay. Content width 1280 px; each page title has a short accent mark on its rule.
- **Motion.** `.page-enter` (one entrance per route), `.message-enter` (new chat messages), `.press` (buttons scale to 0.97), `.menu-enter` (menus and toasts). 160 to 280 ms, ease-out, and all inside `prefers-reduced-motion: no-preference`.
- **Contrast.** `test/themes.test.ts` checks the rail pairs as well as the page pairs in all four themes.
