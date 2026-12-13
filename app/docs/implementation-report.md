# Implementation report: Prompt 02 (app shell and design system)

Date: 13 Dec 2026. Location: `climate-platform/app/` (no Git repository created; code location still undecided).

## What was run

- `npm run build`: passes, all 10 routes prerendered as static pages. `npm run lint` and `npm run typecheck`: clean.
- Fresh copy, `npm ci` then `npm run build`: passes, 0 vulnerabilities.
- Headless Chrome on the production server: every route at 1440, 820 and 360 px wide (30 page loads). All
  return 200 (unknown paths 404 with the custom page), no horizontal overflow, no console errors.
- Interaction checks: mobile drawer opens and navigates; Ctrl+K search finds "pm2" and opens the explorer
  filtered to `?q=pm25`; place form shows validation errors, then accepts Kathmandu and updates the dashboard;
  dark theme applies and persists across pages; notices open; Tab reaches controls with a visible focus ring.

## Completed

- Design tokens (light and dark) in `src/app/globals.css`; design plan and rules in `docs/design-system.md`.
- Shell: grouped sidebar (desktop), drawer (tablet and phone), sticky header with search, live-source count,
  notices, theme toggle, skip link.
- Central route registry `src/config/navigation.ts`; route docs in `docs/routes.md`.
- Eight pages plus `/design-system` and a 404 page; route-level loading and error states.
- Components: metric card and strip, panel, chart container (loading, empty, error, ready), geographic panel
  and place form, kind badge and glyphs, sample badge, filter chips, select, search input, date-range picker,
  source attribution line, info tooltip, skeletons, empty and error states, dialog, toasts.
- Catalogues: data kinds, indicators (10 definitions, UCUM units), sources (facts from `docs/data-sources.md`),
  and the `ProvenanceRecord` type from the architecture.

## Not done (by design or later phases)

- No live data, map, AI, or API routes. Indicator cards show "Unavailable". The one chart is labelled sample data.
- Phase 1 items not in Prompt 02: topic config schema and loader, feature flags, Zod env validation, CI, Vitest
  and Playwright tests, deploy to Vercel.
- Place search by name (needs geocoding, Phase 3); place and range are kept in memory, not in the URL.
- shadcn/ui is not installed; the few overlays use native `<dialog>` and small hand-written components instead.

## Technical decisions

- Next.js 16.5.1 (latest stable on 13 Dec 2026) with its defaults: Turbopack, Cache Components, Partial
  Prefetching. Update when the 15 Dec security release ships.
- Added only two packages: `lucide-react` (icons) and `recharts` (the approved chart library).
- Fonts via `next/font/google`: Instrument Sans and IBM Plex Mono.

## Issues requiring attention

- Two rule files disagree on maps: the approved architecture says MapLibre + OpenFreeMap; the hackathon rules
  say Leaflet + OpenStreetMap. Nothing map-related is installed yet; decide before Phase 3.
- Hackathon rules require pushing to a public GitHub repo every 30 to 45 minutes; no repo exists yet.
- The "Climate developments" slot needs an approved news source, or should be removed.
- Region (Nepal first or global) is still open; the regional comparison waits on it.
