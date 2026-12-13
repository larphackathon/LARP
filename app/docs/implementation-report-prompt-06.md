# Implementation report: Prompt 06 (Gemini climate intelligence assistant)

Setup, architecture, tools, security and limits are in `docs/assistant.md`. Decisions 023–025.

| Item | Status |
| --- | --- |
| Model | `gemini-3.8-flash` (stable; free tier available), set in `src/config/ai.ts`, overridable with `GEMINI_MODEL` |
| API and SDK | Interactions API with SSE streaming, `@google/genai` 3.9.0, server-side only |
| API connectivity | Code path verified against the live endpoint with a deliberately invalid key (clean "key refused" error). A full live answer needs a real `GEMINI_API_KEY`: not yet configured |
| AI tools | 12 read-only tools, Zod-validated, tested against recorded fixtures |
| Climate data connections | Same services as the dashboard: OWID, GISTEMP, NOAA GML, Open-Meteo, NASA POWER, map registry, hotspots, region context. Live availability depends on the host's network |
| Streaming | Gemini stream → our SSE → page, with stop, tool activity and retry states |
| Conversations | Server-side, per-browser (hashed httpOnly cookie), 20 h idle expiry, `previous_interaction_id` chaining, recap when provider state expires, regenerate, delete |
| Grounding | Built as a separate, opt-in research mode; off by default because Google Search grounding is not on the free tier |
| Free vs paid | Free: no charge, prompts may be used by Google, 1-day interaction retention. Paid: per-token price above, no training use, 55-day retention |
| Tests | 25 assistant tests; full suite 170 tests |

## Needs your key or configuration

- `GEMINI_API_KEY` in `app/.env.local` (local) or the host's environment (deployment). Everything else works
  without it, and the assistant says so instead of answering.
- Optional: `GEMINI_TIER=paid` and `AI_WEB_RESEARCH=on` for web research mode.

## Remaining limitations

- Conversations are in server memory (lost on restart, not shared across instances).
- The evidence check compares numbers only.
- Answer quality was not yet evaluated on a question set with a real key; that is the first thing to do once the
  key is set.
