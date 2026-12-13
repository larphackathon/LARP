---
name: climate-data-research
description: Use when choosing, comparing or vetting a weather, air-quality, soil, crop, satellite or climate data provider or dataset before it is integrated, or when someone asks which API covers a region, what it costs, what its licence or rate limits are, or whether a source is trustworthy.
---

# Climate data research

Find out what a provider really offers, from its own pages, before anyone writes an adapter. The output is a
filled-in source checklist that can go straight into `docs/data-sources.md`.

## Where the answers must come from

Use the provider's own documentation, terms and status pages. A blog post, a model's memory, an SDK README
written by someone else, or a comparison site is a lead, not evidence. Every fact you record carries the URL
it came from and the date you checked it.

Prefer, in this order: national meteorological and environmental agencies, intergovernmental bodies (WMO,
ECMWF/Copernicus, FAO), space agencies (NASA, ESA), research data centres (ISRIC, NOAA NCEI), established open
aggregators (OpenAQ, Open-Meteo), then commercial providers.

## Procedure

1. **Check what already exists.** Read `docs/data-sources.md`, `app/src/core/sources.ts` and, when present,
   `docs/data-engine.md`. If the source is already listed, update its row instead of adding a second one.
2. **Define the need.** Indicator codes from `app/src/core/indicators/`, region, time range, temporal
   resolution, and whether the page needs it live or a batch job can precompute it.
3. **Collect each fact from the provider's own pages** (WebSearch, then WebFetch the official page):
   - what it measures and the honest data kind (`observed`, `historical`, `modelled`, `forecast`);
   - auth method and whether a key can stay server-side;
   - published rate limits and what happens when exceeded (HTTP 429, throttling, ban);
   - licence, required attribution text, and commercial-use terms (free tiers are often non-commercial);
   - spatial coverage and resolution; temporal coverage, resolution and latency;
   - update frequency (this becomes the cache TTL);
   - known limitations, gaps, deprecations and planned API versions.
4. **Check coverage where it matters.** For station networks (OpenAQ, NOAA), look up how many stations exist
   in the deployment region and how recent their readings are. Thin coverage is a finding, not a footnote.
5. **Compare candidates in one table** with the same columns as `docs/data-sources.md`. Mark any cell you
   could not confirm as `Not verified` rather than guessing.
6. **Recommend.** Name one primary source and, only if it measures the same quantity, one fallback. Say why
   each fits the project's rules (keyless or server-side key, open licence, live vs batch).

## What to watch for

| Trap | What to do |
| --- | --- |
| "Current" weather that is really model output | Record it as `modelled`, as with Open-Meteo |
| A dataset mirrored by an aggregator | Record the upstream provider and its licence too |
| Limits quoted per key, per IP and per project differently | Record the unit of the limit |
| Docs for an old API version | Check the version and its sunset date |
| Copernicus, Earth Engine and other queued or quota-based services | Batch jobs only, never page requests |
| Chat connectors (AccuWeather, Tomorrow.io widgets) | They help you look, they are not an app data source. Never copy their values into the app or fixtures; using a provider in the app means researching its own API terms like any other source |

## Output

A Markdown block shaped like the "Before adding a new source" checklist in `docs/data-sources.md`, with a
citation URL and check date on every answer, followed by the recommendation. Hand implementation to the
`climate-api-integration` skill.
