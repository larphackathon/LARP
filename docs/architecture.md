# System architecture

Approved: 13 Dec 2026. Decisions and their reasons are logged in `decisions.md`.

The browser never talks to a data or AI provider directly. Every call goes through server routes that apply the
topic config, caching, rate limits and provenance tagging. The same pipeline serves the dashboard, the map and
the AI assistant.

## Diagram

```mermaid
flowchart TB
  subgraph P[Presentation layer - browser]
    UI[App shell and design system]
    DASH[Dashboard modules]
    MAP[Map view - MapLibre]
    CHAT[AI assistant UI]
  end

  subgraph S[Server - Next.js route handlers]
    API[Typed API routes /api/*]
    CFG[Topic config loader + feature flags]
    INTEL[Climate intelligence services<br/>indicators, regional analysis, comparisons]
    AIO[AI orchestrator<br/>prompt assembly, tool calls, citations]
  end

  subgraph D[Data integration layer]
    REG[Adapter registry]
    PROV[Provenance tagger + validator]
    CACHE[Cache + rate limiter + circuit breaker]
    A1[Open-Meteo adapter]
    A2[NASA POWER adapter]
    A3[OpenAQ adapter]
    A4[NASA FIRMS adapter]
    A5[NOAA NCEI adapter]
    A6[Copernicus batch jobs]
    A7[Earth Engine batch jobs]
  end

  subgraph AI[AI provider layer]
    IF[AIProvider interface]
    GEM[Gemini adapter]
    CLA[Claude adapter]
  end

  subgraph ST[Persistence - added only when needed]
    KV[(Shared cache / KV)]
    DB[(Postgres + PostGIS<br/>reports, users, precomputed layers)]
  end

  TOPICS[/topics/*.config.ts<br/>validated with Zod/]

  UI --> API
  DASH --> API
  MAP --> API
  CHAT --> API
  API --> CFG
  CFG --> TOPICS
  API --> INTEL
  API --> AIO
  INTEL --> REG
  AIO --> IF
  AIO -- tool calls --> INTEL
  IF --> GEM
  IF --> CLA
  REG --> CACHE
  CACHE --> PROV
  PROV --> A1 & A2 & A3 & A4 & A5
  A6 --> DB
  A7 --> DB
  REG --> DB
  CACHE --> KV
```

## Layers

| Layer | Owns | Never does |
| --- | --- | --- |
| Presentation | Layout, design tokens, accessible components, charts, map rendering, data-kind badges | Hold secrets, call providers, compute science |
| Server API | Request validation, topic resolution, response shaping | Provider-specific parsing |
| Climate intelligence | Indicator definitions, unit conversion, regional aggregation, comparisons, staleness rules | Fetch raw data itself |
| Data integration | One adapter per provider, normalising to provenance records; caching, rate limiting, retries | Invent or interpolate values without labelling them modelled |
| AI | Provider-neutral chat, tool calling, structured output, citation of evidence records | Answer climate facts without a tool result or a clear "no data" |
| Persistence | Reports, users, precomputed layers, AI interaction logs (later phases) | Exist before a feature needs it |

## Key flows

1. **Dashboard read.** The UI calls `/api/indicators?topic=…&lat=…&lon=…`. The server loads the topic config
   and asks the registry for each indicator. The cache answers or the adapter fetches, and each value returns
   as a provenance record.
2. **AI question.** The orchestrator sends the question, the topic's AI instructions and a read-only tool list
   (the same intelligence services). The model calls tools, and the server runs them and returns provenance
   records. The final answer cites record IDs and is stored as an `ai_interpretation` record.
3. **Heavy sources.** Copernicus and Earth Engine run as scheduled or on-demand server jobs that write
   precomputed results with provenance. Page loads never wait on their queues.

## Technology stack

| Concern | Choice | Why |
| --- | --- | --- |
| Language | TypeScript (strict) | One type system across UI, server, config and the provenance schema |
| Framework | Next.js App Router, patched 16.5.x line or later | Server routes keep keys off the client in the same repo. Server rendering. Mature. A security release was scheduled for 15 Dec 2026 ([notice](https://nextjs.org/blog/upcoming-nextjs-security-release-december-2026)) |
| Runtime | Node.js LTS (v22, v24 and v26 listed as LTS on [nodejs.org](https://nodejs.org/about/releases/)) | Newest LTS the host supports |
| Styling | Tailwind CSS + CSS-variable design tokens | Per-topic theming by config |
| Components | shadcn/ui (Radix primitives, copied into the repo) | Accessible and easy to restyle, with no black-box dependency |
| Maps | MapLibre GL JS + OpenFreeMap tiles | Open source and keyless, already proven on the reference site |
| Charts | Recharts (the only chart library) | Declarative React charts for time series |
| Validation | Zod | Topic config, env vars, adapter output and AI structured output |
| Client data | TanStack Query | Client caching, retries and stale handling |
| Server cache | In-process LRU, then Upstash Redis or the host's KV when running on more than one instance | No infrastructure until it is needed |
| Database (Phase 6) | Managed Postgres + PostGIS (e.g. Supabase or Neon) | Spatial queries for reports and regions |
| AI | Own `AIProvider` interface; Google Gen AI SDK, Anthropic SDK | Swap or combine providers without touching features |
| Testing | Vitest (unit tests, adapter fixtures), Playwright (smoke tests) | Fast and TypeScript-native |
| Lint | ESLint + Prettier + a check that blocks secrets in `NEXT_PUBLIC_*` | Catches key exposure at build time |
| Hosting | Vercel | First-class Next.js support, env management, preview deploys |
| Packages | npm | Works on Windows with no extra tooling |

Deliberately left out: a separate backend service, a message queue, Kubernetes, a vector database and an agent
framework. Each can be added later if a specific feature needs it.

## Topic configuration

```ts
// topics/air-quality.config.ts  (illustrative; validated by a Zod schema in src/core/topic.ts)
export default defineTopic({
  id: "air-quality",
  title: "Clean Air",
  summary: "...",
  theme: { accent: "#2f6f4e" },
  defaultRegion: { name: "Kathmandu", lat: 27.7017, lon: 85.3206 },
  modules: { currentConditions: true, forecast: true, airQuality: true, historicalTrend: true, assistant: true, communityReports: false },
  indicators: ["pm25", "pm10", "no2", "temperature_2m", "wind_speed_10m"],
  sources: ["openaq", "open-meteo", "nasa-power"],
  mapLayers: ["openaq-stations"],
  infoPanels: ["what-is-pm25", "health-guidance"],
  ai: { instructions: "prompts/air-quality.md", allowedTools: ["getIndicator", "getTimeSeries", "listStations"] },
});
```

Indicators live in one shared catalogue (`src/core/indicators/*.ts`) with code, name, unit, data kind, valid
sources and an explanation. Topics reference indicators by ID and never redefine them. The schema rejects
unknown IDs.

## Provenance record

Every climate value travels as this record. It is a TypeScript type plus a Zod schema from Phase 1, and it
becomes a database table only in Phase 6.

```ts
type DataKind = "observed" | "historical" | "modelled" | "forecast" | "ai_interpretation";

interface ProvenanceRecord {
  id: string;                                   // stable hash of source + query + valid time
  kind: DataKind;

  // 1. Data source + 8. Source attribution
  source: {
    providerId: string;                         // "openaq"
    datasetId: string;                          // "openaq-v3-measurements"
    datasetVersion?: string;
    url: string;                                // exact request or landing page, without secrets
    licence: string;                            // "CC-BY-4.0" or provider-specific
    attribution: string;                        // text the UI must display
    upstream?: { name: string; licence?: string }[];
  };

  // 2. Measurement or indicator
  indicator: { code: string; name: string; description?: string };
  value: number | string | null;                // null = no data, never a guess

  // 5. Units
  unit: string;                                 // UCUM code, e.g. "ug/m3", "mm", "Cel"

  // 3. Geographic location
  location: {
    lat: number; lon: number;
    geometry?: GeoJSON.Geometry;                // station point, grid cell or region polygon
    name?: string; adminArea?: string; country?: string;
    spatialResolution?: string;                 // "station", "0.5 deg grid"
  };

  // 4. Timestamp
  time: {
    validFrom: string; validTo?: string;        // ISO 8601 UTC: the period the value describes
    issuedAt?: string;                          // forecast or model run time
    retrievedAt: string;                        // when we fetched it
    timezone?: string;                          // display only
  };

  // 6. Update frequency
  updateFrequency: string;                      // ISO 8601 duration, e.g. "PT1H", "P1D"
  expectedLatency?: string;                     // e.g. "P2D" to "P7D" for NASA POWER

  // 7. Data quality or limitations
  quality: {
    flags: string[];                            // provider QC flags as given
    limitations: string[];                      // "low-cost sensor", "model grid cell, not station"
    stale: boolean;                             // computed from validTo + updateFrequency
  };

  // 9. Confidence, only where scientifically justified
  uncertainty?: {
    type: "interval" | "ensemble_spread" | "probability" | "provider_flag";
    lower?: number; upper?: number; level?: number;
    statement: string;                          // origin: provider field or documented method
  };

  // Lineage: required for ai_interpretation and derived values
  derivedFrom?: string[];                       // evidence record IDs
  generatedBy?: { provider: string; model: string; promptVersion: string };
}
```

Rules: fill `uncertainty` only from a provider field or a documented, reviewed method. No record ever carries a
generic accuracy percentage.

## Database (Phase 6 onward)

Topic and indicator configuration stays in the repository, where it is versioned and reviewed. The database
holds runtime data only.

| Table | Purpose | Key columns |
| --- | --- | --- |
| `provenance_records` | Stored or precomputed values (batch jobs, AI answers) | All record fields; `geometry` as PostGIS; indexes on `indicator_code`, `valid_from`, `geometry` |
| `ai_interactions` | Assistant conversations, for audit and evaluation | Session, topic, provider, model, prompt version, evidence record IDs, flags |
| `community_reports` | User observations | Category, geometry, observed_at, description, media refs, status |
| `moderation_events` | Review trail | Report ID, moderator, decision, reason, time |
| `users` | Only if sign-in is required | Managed by the auth provider |
| `job_runs` | Batch job history (Copernicus, Earth Engine) | Job, parameters, status, record count, errors |

The live cache stays outside the database.

## Security and reliability

### Secrets and configuration

- All provider keys live in server-side env vars. `.env*` files are git-ignored, and `.env.example` lists the
  variable names only.
- Env vars are validated with Zod at startup. A missing required key stops the app. A missing optional key
  turns off the module that depends on it.
- Secrets never use the `NEXT_PUBLIC_` prefix. A lint rule and a CI check fail the build if a key-like value
  appears in client bundles.
- URLs stored in provenance records are stripped of keys and tokens.
- Earth Engine and Copernicus credentials are held only by server jobs.

### Unavailable APIs and rate limits

- Every adapter call has a timeout, limited retries with exponential backoff on 429/5xx, and a circuit breaker
  per source.
- A token-bucket limiter per source runs below the provider's published limit (`data-sources.md`).
- The cache uses stale-while-revalidate, and the UI always shows the valid time. A value is marked stale once
  it is older than its update frequency allows.
- If a source fails and there is no usable cache, the module shows "Data unavailable from [source] right now".
  It never switches to another source or fills in placeholder numbers silently.
- `/api/health` reports each source's status before demos.

### Application security

- Zod validation on every API route (coordinates, dates, topic IDs).
- Per-IP rate limits on public routes, stricter on the AI route to protect cost and quota.
- A Content Security Policy and secure headers. No `dangerouslySetInnerHTML` on AI or user text.
- AI tools are read-only and tool output is treated as data. Answers are checked against the cited records.
  Personal data is never sent to free-tier AI endpoints.
- Community reports (Phase 6) get moderation before publication, location fuzzing, file-type and size limits,
  and abuse rate limits.
- Keep dependencies few and pinned by the lockfile, run `npm audit` in CI, and keep the framework on its
  latest patched line.

### Scientific reliability controls

- The provenance record is mandatory, so components cannot render a number without one.
- Data-kind badges and source lines are built into each component.
- A predictive or classification feature ships only with a written evaluation (task, validation dataset,
  metric, result), shown next to the feature.
