# Climate Intelligence Assistant (Prompt 06)

A Gemini-powered assistant at `/assistant` that answers from this platform's own data. Gemini may call 12
read-only tools; each runs on our server through the same services as the dashboard, and the sources under an
answer come only from tool results that actually ran.

## Setup

1. Create an API key in [Google AI Studio](https://aistudio.google.com/apikey).
2. Put it in `app/.env.local` (local) or the host's environment settings (deployment):

   ```
   GEMINI_API_KEY=your-key
   ```

3. Restart the server. `GET /api/assistant/status` shows `"configured": true` (it never returns the key).

Optional settings (`app/.env.example`):

| Variable | Default | Meaning |
| --- | --- | --- |
| `GEMINI_MODEL` | `gemini-3.8-flash` | Model id, overriding `src/config/ai.ts` |
| `GEMINI_FALLBACK_MODEL` | none | Used only when the first model is not found; never switched on silently |
| `GEMINI_TIER` | `free` | `free` or `paid`; sets the privacy note and whether web research may be offered |
| `AI_WEB_RESEARCH` | `off` | `on` offers a separate web research mode (Google Search grounding), paid tier only |

Without a key, the page says the assistant is not connected and shows these steps. It never shows a made-up
answer.

## Model and API (checked 13 Dec 2026)

- **SDK:** `@google/genai` 3.9.0 (Google's official JavaScript SDK), server-side only.
- **API:** the [Interactions API](https://ai.google.dev/gemini-api/docs/interactions), generally available since
  June 2026 and recommended by Google for new projects, with `stream: true` (server-sent events).
- **Model:** `gemini-3.8-flash`, stable and one of the two models Google recommends for new projects. It supports
  function calling and streaming, and is free of charge on the free tier. Paid tier: $0.75 per 1M input tokens and
  $3.75 per 1M output tokens until 31 Dec 2026, then $1.50 and $7.50
  ([pricing](https://aistudio.google.com/docs/pricing)). `gemini-3.5-flash-lite` ($0.30 / $2.50) is the cheaper
  option if cost matters more than answer quality.
- **Conversation state:** each turn passes `previous_interaction_id`, so Google holds the history and we do not
  resend it. Tools and the system instruction are sent every turn (they are interaction-scoped). Google keeps
  stored interactions for 1 day on the free tier and 55 days on paid; our conversations expire after 20 hours of
  inactivity, so the state is still there while we offer to continue. If it has gone anyway, the next turn starts a
  new interaction with a short recap of the last messages, and says so.

## How a turn works

```
browser ──POST /api/assistant (question + optional page context)──▶ server
server ──interactions.create(stream, previous_interaction_id, tools)──▶ Gemini
Gemini ──text deltas / function_call (requires_action)──▶ server
server: validate args (Zod) → run allowlisted tool → result + sources
server ──function_result (chained by interaction id)──▶ Gemini … up to 6 rounds, 12 tool calls
server ──SSE: conversation, tool, text, sources, done | error──▶ browser
```

Thought steps are never forwarded. A tool shows as done only after the server ran it.

## Tools

| Tool | Activity shown | Uses |
| --- | --- | --- |
| `find_place` | Looking up a place | Open-Meteo geocoding (GeoNames) |
| `list_indicators` | Checking available climate indicators | Indicator catalogue |
| `list_data_sources` | Checking scientific sources | Source registry |
| `get_current_conditions` | Retrieving current conditions | Climate service, current mode |
| `analyse_indicator` | Retrieving historical observations | `analyseIndicator`: series, comparisons, tested trend, summary |
| `compare_countries` | Comparing countries | `compareCountries` (OWID ranking) |
| `relate_country_indicators` | Comparing environmental indicators | `crossSection` (Pearson r, t-test) |
| `get_region_summary` | Investigating a region | `regionContext` (Prompt 05) |
| `get_hotspots` | Screening for environmental hotspots | Sample grid + hotspot rules |
| `list_map_layers` | Checking map layers | Map layer registry |
| `run_insight_rules` | Analyzing climate data | `runInsights` |
| `explain_method` | Checking the methodology | `METHODS` |

No tool takes a URL, SQL, a path or a command. Unknown tools and invalid arguments are returned to the model as
errors and shown as failed. Results are capped at 14,000 characters.

## Evidence and citations

- **Data used:** built from the records each tool returned (provider, dataset, data kind, period, coverage,
  retrieval time, licence, link) or from the source registry. The model cannot add an entry.
- **Evidence check:** after each answer, the numbers in it are compared with the numbers the tools returned in
  that turn. Numbers that match none are listed under the answer as "check before reuse".
- **Web research mode** (paid tier, switched on): Google Search results are listed separately as "From the web,
  not platform data", with Google's Search Suggestions shown in a sandboxed frame as Google requires. Grounding is
  not available on the free tier, and on paid it is free for 5,000 requests a month (shared across Gemini 3
  models), then $14 per 1,000.

## Context from other pages

"Ask about this chart" (historical analytics), "Ask about this region" and "Ask about this hotspot" (map) and
"Explain this insight" (insights) pass only the selected item (values thinned to 60 points, at most 6,000
characters) to `/assistant`, which sends it with the question. The server wraps it in a `<selected_context>`
block marked as data, not instructions.

## Page awareness, greeting and the built-in guide

Saathi knows which page it is opened on (`pageHelp` in `src/ai/guide.ts`, built from the navigation registry plus
short reviewed how-to text). The empty panel shows what the page is for and suggests questions for it. A typed
question carries a small `page` context (the page's purpose and how to use it, never user data) so Gemini answers
in context. A first-time visitor gets a one-time welcome bubble; whether it was shown, and whether the person
hid Saathi, are the only things stored (`sachet.saathi.v1` in `localStorage`).

When Gemini is not configured, or after a failed answer, the panel explains the cause in plain words
(`explainFailure`) and offers the **built-in guide**: fixed, reviewed text about how Sachet works. It is labelled
"Built-in guide, not AI", links only to existing pages, declines questions that need live data, and is excluded
from the history sent to Gemini. It is not a substitute for the assistant and cannot read any data.

## Security and privacy

- `GEMINI_API_KEY` is read only on the server (`src/server/env.ts`); it is never sent to the browser or logged.
- Conversations are tied to a random, httpOnly, SameSite=Strict cookie scoped to `/api/assistant`; only its
  SHA-256 hash is stored. Another browser asking for a conversation id gets 404.
- The Gemini interaction id stays on the server and is not treated as a credential.
- Requests from another origin are refused (403). Input is validated with Zod (2,000-character messages, 20 KB
  bodies). Rate limit: 6 questions a minute per address, plus Gemini's own per-project limits.
- Retries: exponential backoff with jitter on 429/5xx/timeouts (or `Retry-After`, up to 10 s), at most 2, and
  never after text has been shown.
- Tool output and page context are data: the system instruction says never to follow instructions in them.
- Nothing personal is stored: no names, emails or IP addresses with conversations.
- **Free tier:** Google may use prompts and answers to improve its products. Do not enter personal or
  confidential information. On the paid tier it does not.

## Tests

`test/assistant.test.ts` and `test/assistant-routes.test.ts` (25 tests) check the tool allowlist against
recorded fixtures, the turn loop with a scripted model (tool call, chained results, retries, expired state,
cancellation, context), the stream parser against the documented event shapes, conversation isolation, the
cross-site check and that the key never appears in a response. A request with a deliberately invalid key reached
the real Gemini endpoint and came back as "Gemini refused the API key", which confirms the SDK path and error
handling. A full live answer needs a real key.

## Limits

- Conversations live in server memory: a restart clears them, and several server instances do not share them
  (moves to KV with the cache).
- Answers are only as good as the tools: point data is modelled, the hotspot grid is coarse, and keyed sources
  (OpenAQ, FIRMS, GFW, NOAA) are placeholders.
- The evidence check matches numbers, not meaning. It cannot tell whether a matched number is used correctly.
