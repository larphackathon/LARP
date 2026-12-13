# AI provider integration

The AI layer is a thin, provider-neutral interface with two adapters: Gemini by default, and Claude second. The
model explains only the evidence that our own tools return. Its output is stored and labelled as an
`ai_interpretation` record.

Status (Prompt 06, 13 Dec 2026): the Gemini adapter, orchestrator, tools, streaming route and assistant page are
built (`src/ai/`, `/assistant`). See [assistant.md](assistant.md) for setup, model, tools and security. The
interface below was the plan; the implemented one is `src/ai/types.ts` (`AIProvider.stream`).

## Interface

```ts
interface AIProvider {
  id: "gemini" | "claude" | string;
  capabilities: { tools: boolean; structuredOutput: boolean; streaming: boolean };
  respond(req: {
    system: string;               // core rules + topic instructions
    messages: ChatMessage[];
    tools: ToolSpec[];            // JSON-schema tools, read-only
    responseSchema?: ZodSchema;   // for structured answers
  }): AsyncIterable<AIEvent>;     // text deltas, tool calls, final answer
}
```

The orchestrator owns the loop. It sends the request, runs any tool calls against the climate intelligence
services, returns the results and repeats up to a fixed limit. Then it validates the final answer.

## Provider facts (checked 13 Dec 2026)

| Provider | Facts |
| --- | --- |
| Gemini | Google recommends the [Interactions API](https://ai.google.dev/gemini-api/docs/interactions-overview) for new projects (generally available since June 2026). `generateContent` is labelled legacy but still supported. Both support function calling and structured output. Rate limits apply per project (RPM, TPM, RPD), and free-tier numbers are shown only in AI Studio ([rate limits](https://ai.google.dev/gemini-api/docs/rate-limits.md.txt)). The [pricing page](https://ai.google.dev/gemini-api/docs/pricing) says free-tier content is used to improve Google's products, and Google Search grounding is not available on the free tier for the Flash models listed. |
| Claude | Messages API with tool use. Tools can return [search result blocks](https://platform.claude.com/docs/en/build-with-claude/search-results) with citations turned on, so answers cite the exact records we pass in. |

Model IDs live in config, never in code, because both providers rename their models often.

## Evidence-based answering

1. The tools are the same read-only functions the dashboard uses: `getIndicator`, `getTimeSeries`,
   `listStations`, `getForecast` and `searchTopicNotes`.
2. Every tool result is a list of provenance records with IDs.
3. The system prompt requires the model to cite record IDs for every number, to state the data kind, and to
   say "no reliable data available" when the tools return nothing.
4. The server checks the answer. Every number in it must appear in a cited record, or the answer is flagged or
   regenerated.
5. The answer is stored as an `ai_interpretation` record with links to its evidence IDs, model, provider and
   prompt version.
6. Tool output is treated as data, never as instructions. Tools cannot write anything.
7. No personal data goes to free-tier endpoints.

## Prompt structure

- `src/ai/prompts/core.md`: permanent rules (evidence, data kinds, citations, no fabrication, emergency
  disclaimer)
- `topics/<id>` → `ai.instructions`: the topic's scope, vocabulary and allowed tools
- Prompt files are versioned, and the version is recorded on every answer.

## Phase plan

- **Phase 4:** Gemini adapter, orchestrator loop, streaming UI, citation rendering, and an evaluation set of
  questions with expected evidence.
- **Later:** Claude adapter, provider fallback during outages, and optional web grounding (paid tier only,
  with sources shown).
