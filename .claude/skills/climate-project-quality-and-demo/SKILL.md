---
name: climate-project-quality-and-demo
description: Use when asked to review, audit or test the whole app, check if it is ready for the competition, judges or a live demo, prepare demo scenarios or a demo script, or find what could break during a presentation.
---

# Project quality and demo readiness

Produce a prioritised, evidence-backed readiness report. Every finding names what was checked and how; never
report a test as passing unless it ran in this session.

## Procedure

1. **Baseline.** `git log`, open PRs, `docs/roadmap.md` and the latest `app/docs/implementation-report.md`.
   List what is implemented, partial and planned. Do not assume planned features exist.
2. **Automated checks** in `app/`: `npm ci` (or `npm install`), `npm run lint`, `npm run typecheck`,
   `npm run test` and `npm run build`. Record each command's real result. If a script does not exist yet, say
   so.
3. **Run the app** (`npm run dev`) and walk every route in `app/docs/routes.md` with a browser (Playwright
   when available) at phone and desktop widths, light and dark themes, keyboard only. Capture screenshots
   and console errors.
4. **Data honesty pass**, per screen:
   - every value shows kind, valid time, attribution and stale state;
   - unavailable sources show "unavailable", not zeros or sample data without a badge;
   - forecasts never read as observations; nothing stale says "live".
5. **Source health.** `GET /api/health?probe=1` when present. Note which sources are down or rate-limited
   and how the UI behaves when they are (simulate with `DISABLED_SOURCES` when present).
6. **Security pass.** No secrets in client bundles or `NEXT_PUBLIC_*`, no keys in logged or stored URLs, no
   committed `.env` files, input validation on every `/api` route, AI tools read-only. Use the
   `security-review` command or the Security Guidance plugin when available.
7. **AI assistant** (once it exists): answers cite record IDs, refuse to invent data, handle "no data", and
   resist prompt injection in tool output.
8. **Performance.** Build output sizes, first load on a throttled connection, map and chart responsiveness,
   number of API calls per page against provider limits.
9. **Accessibility.** WCAG 2.2 AA: contrast, focus order, labels, colour never the only carrier of meaning.

## Demo preparation

- Pick 3 to 5 scenarios that cover weather, AQI and farming, each with a place, a question and the expected
  screen. Prefer places with good station coverage.
- For each, list what live sources it depends on and a fallback if one is down (cached state, a different
  place). Never fake data to rescue a demo; an honest "unavailable" state is part of the story.
- Check provider rate limits against a rehearsal plus the live run.
- Note the time zone of the demo venue and of the demo places.

## Report format

1. Verdict in one sentence.
2. Blockers (would fail live), then High, Medium, Low. Each: what, where (`file:line` or route), evidence,
   fix.
3. Commands run with their real results.
4. Demo scenarios with dependencies and fallbacks.
5. What was not checked and why.

Fixes go in separate, focused changes; this skill reports, it does not rewrite the app.
