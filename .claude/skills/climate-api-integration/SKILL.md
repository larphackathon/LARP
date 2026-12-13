---
name: climate-api-integration
description: Use when writing or changing code that calls a weather, air-quality, soil, satellite or climate data provider - new adapters, API routes, caching, rate limiting, retries, fallbacks, API keys or env vars, fixtures, or fixing 429s, timeouts and provider errors.
---

# Climate API integration

Add or change a provider integration the way the platform already does it: one adapter, server-side only,
normalised to provenance records, resilient, tested with fixtures.

## Before writing code

1. The source has a completed checklist in `docs/data-sources.md` (use `climate-data-research`). No checklist,
   no adapter.
2. Read `docs/data-engine.md` and `app/src/adapters/shared/` when present. Reuse `defineAdapter()`,
   `makeRecord()` and `SourceClient`; never write a second HTTP client, cache or limiter.
3. Check current library and framework docs (Context7 or the official docs) instead of relying on memory.
   `app/AGENTS.md` warns that this Next.js version differs from older ones.

## The pattern

```
browser -> /app/api route (Zod-validated input, per-IP limit)
        -> service (src/services) -> adapter registry -> adapter
        -> SourceClient: cache -> circuit breaker -> token bucket -> fetch (timeout, retries)
```

| Concern | Rule |
| --- | --- |
| Where it runs | Server only. The browser never calls a provider |
| Secrets | Server env vars validated with Zod (`app/src/server/env.ts` when present); never `NEXT_PUBLIC_`; add the name, empty, to `app/.env.example` |
| URLs | Strip `key`, `token`, `secret` and similar params before storing or logging. Never log response bodies |
| Timeout | Every request; longer only for large file downloads |
| Retries | Exponential backoff with jitter on network errors, timeouts, 429 and 5xx; respect `Retry-After` within a cap; other 4xx fail at once |
| Rate limit | Token bucket below the published limit, per the unit the provider uses |
| Circuit breaker | Open after repeated failures, retry later; report it in `health()` |
| Cache TTL | The source's update frequency; serve expired values only marked stale |
| Errors | Map to a typed provider error with a plain reason; never throw a raw provider error |
| Output | `ProvenanceRecord`s with honest `kind`, `retrievedAt` separate from valid time, attribution and licence |
| Fallback | Only to a source measuring the same quantity, listed in the reviewed fallback table; the record names the substitution and keeps its own kind |
| Heavy sources | Copernicus, Earth Engine and other queued services run as batch jobs, never in a request |
| Credentials missing | Placeholder adapter: no request, `health()` = not connected, UI shows "unavailable" |

## Steps

1. Send one real request by hand and save the response under `app/test/fixtures/` with a README line (strip
   any key from the saved URL).
2. Add the registry entry and indicator mappings.
3. Write the adapter; register it.
4. Add fixture tests: parsing, units, missing values, timestamps, a 429 and a 5xx path. Tests never call live
   APIs.
5. Run `npm run lint`, `npm run typecheck` and `npm run test` in `app/` and report the real output.
6. Update `docs/data-sources.md`, `docs/data-engine.md` and `docs/decisions.md` if a decision changed. State
   any new dependency and its reason in the PR.

## Do not

- Do not add a provider SDK when a plain `fetch` will do.
- Do not connect a chat connector or MCP server and call that an app integration; the app has its own adapters.
- Do not touch production databases or deployment settings as part of an integration.
