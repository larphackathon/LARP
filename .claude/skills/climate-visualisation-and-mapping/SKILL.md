---
name: climate-visualisation-and-mapping
description: Use when building or changing maps, map layers, legends, station markers, hotspot views, time-series or comparison charts, colour scales, sparklines or dashboard cards that display climate, weather, AQI or farming values, or when a chart or map is slow, unreadable or inaccessible.
---

# Climate visualisation and mapping

Make every chart and map honest about data kind, time and source, readable without colour, and fast.

## Use what exists

- Charts: Recharts only (decision 003). Start from `app/src/components/ui/chart-container.tsx` and the
  existing chart components in `app/src/components/charts/`. Read `app/docs/design-system.md` and the
  `/design-system` page before adding a component.
- Maps: MapLibre GL JS with OpenFreeMap tiles (decision 003), no Mapbox or Google Maps. Check
  `app/src/components/ui/geo-panel.tsx` and any existing map component before writing a new one.
- Kind badges, legends and glyphs come from `app/src/core/data-kinds.ts` and
  `app/src/components/ui/kind-badge.tsx`. Attribution comes from `source-attribution.tsx`.
- Search before adding: one component per job.

## Every visual shows

1. The data kind (glyph plus text, never colour alone).
2. The valid time or period, in the location's time zone, and a stale marker when stale.
3. Units in the axis or legend (display symbol, stored as UCUM).
4. Source attribution, visible where the value appears.
5. Missing data as a gap or a hatched "unavailable" state, never a zero or an interpolated line.
6. Forecast segments visually distinct from observed or modelled history (dashed line, lighter fill, label).
7. Sample data, where it still exists, with the "Sample data" badge.

## Colour and legends

- Use sequential scales for magnitudes, diverging scales only around a meaningful midpoint (anomaly = 0).
- AQI colours belong to the named scale; do not reuse one agency's colours for another scale.
- Check contrast for WCAG 2.2 AA in light and dark themes. Pair colour with labels, patterns or glyphs.
- Legends state the scale, the thresholds and their source.

## Maps

- Station markers show station name, provider, kind and last reading time in the popup or panel, and are
  keyboard reachable.
- Gridded layers state their resolution; do not imply street-level precision.
- Cluster or simplify dense points; load large layers lazily; precompute heavy rasters as batch jobs.
- Keep a non-map way to reach the same information (list or table) for accessibility.

## Charts

- Time series: real time axis, consistent intervals, gaps preserved, baseline period labelled.
- Comparisons: same unit, same period, same kind. Rank only values from the same year or period.
- Keep a data table or text summary available for screen readers.

## Verify

Run the app and check the change in a browser (Playwright, when available) at phone and desktop widths, in
both themes, and with keyboard only. Run `npm run lint` and `npm run typecheck` in `app/`.
