# Sachet hazard intelligence

Prompt 3, 13 Dec 2026. How Sachet turns provider data into per-hazard assessments. Thresholds and their
citations are in [RISK_METHODOLOGY.md](RISK_METHODOLOGY.md); sources in [DATA_SOURCES.md](DATA_SOURCES.md).

## 1. Supported hazards

| Hazard | Level given? | Input | Kind |
| --- | --- | --- | --- |
| Rainfall | Yes | Open-Meteo daily rain forecast, next 3 days | forecast |
| River flow (flood context) | Yes, when the comparison record is available | GloFAS discharge forecast + the same cell's 1991–2020 simulated record | forecast, modelled |
| Air quality | Yes | CAMS PM2.5 (concentration, not an AQI) | modelled |
| Wildlife conflict context | Yes, as context | Verified and documented incidents within 15 km | historical / verified |
| Landslide | **No** (rainfall context text only) | Rain forecast | — |
| Fire | **No** until FIRMS has a key | — | — |

## 2. Data flow

```mermaid
flowchart LR
  REQ["GET /api/sachet/assess<br/>or POST /api/sachet/ingest"] --> RES["resolvePlace<br/>district id or point → district"]
  RES --> GI["getIndicatorData (existing)<br/>adapter registry: timeout, retry,<br/>breaker, token bucket, cache"]
  GI -->|ok| NORM["ProvenanceRecord<br/>kind, valid time, retrievedAt, UCUM unit,<br/>attribution, validation"]
  GI -->|fail| CACHE["last stored real values<br/>(evidence_records, is_demo = false)"]
  NORM --> STORE[("evidence_records<br/>upsert on record_id")]
  NORM --> FR["freshnessOf()"]
  CACHE --> FR
  DB[("incidents<br/>verified + documented")] --> ENG
  FR --> ENG["risk engine<br/>one rule per hazard"]
  ENG --> RA[("risk_assessments")]
  ENG --> OUT["assessments + summary<br/>+ input status (live / cached / unavailable)"]
  REQ -. ingest only .-> RUNS[("ingestion_runs<br/>one row per source")]
```

## 3. Normalisation and provenance

Provider parsing stays in the existing adapters (`src/adapters/open-meteo`). Sachet adds no provider code
except one additive option: the flood adapter accepts `from`/`to` in series mode to fetch a fixed
historical range (`start_date`/`end_date`). Every value is a validated `ProvenanceRecord`; Sachet stores the
whole record in `evidence_records.record` with `kind`, `valid_from`, `valid_to`, `issued_at`, `retrieved_at`
and `source_id` as columns. The provenance id is a hash of provider, dataset, variable, place and valid time,
so a refresh of the same forecast day updates one row instead of adding another (no duplicates), and two
different events at the same place are never merged.

Record categories stay distinct: forecasts and model values in `evidence_records.kind`; official warnings
would set `is_official_warning` (none connected); incidents keep `origin` and `verification_status`;
assessments live in `risk_assessments` and always carry "Sachet estimate, not an official warning"; demo rows
carry `is_demo`. API responses expose `category: live | demo` on evidence and `status: live | cached |
unavailable` for every input of an assessment.

## 4. Freshness model (`services/sachet/freshness.ts`)

| Kind | Age measured from | fresh | aging | stale | expired |
| --- | --- | --- | --- | --- | --- |
| forecast | issue time (or retrieval if none) | ≤ 1 update cycle | ≤ 2 cycles | > 2 cycles | the forecast period has ended |
| observed, modelled | end of the valid period | ≤ 1 cycle + latency | ≤ 2 cycles + latency | beyond | — |
| historical | — | always (context; weighed by event date instead) | — | — | — |

`unavailable` = no value; `unknown` = no usable update frequency or time. Cycles come from each record's own
`updateFrequency` (forecast PT1H, air quality PT12H, flood P1D). Only fresh and aging values are used as
current conditions. Aging lowers confidence one step. Stale and expired values stay visible as history but a
rule that needs them returns `insufficient_data`.

## 5. Confidence

Describes the evidence, never the chance of an event: measurement at a station → high; model or forecast at
a grid cell → medium; any demo value → low; one step lower for aging inputs; rule-specific caps (air quality
≤ medium; a near-dry GloFAS cell → low). The reason is always written out.

## 6. Insufficient data

Every rule returns `insufficient_data` when a required input is missing, stale or expired, and lists what is
missing. No rule returns `low` for missing data. The place summary names the hazard(s) driving the highest
level and lists those that could not be assessed; it says "not the same as low concern" when none could.

## 7. Wildlife and AQI cautions

Wildlife: only verified incidents and documented historical rows count; unverified, rejected and duplicate
reports never do. Output is context ("documented in the area"), never a prediction, probability or movement.
AQI: Sachet levels PM2.5 concentrations against WHO values; it never mixes AQI scales. The CAMS European AQI
the adapter can return is not used for levels. Weather is never presented as the cause of pollution.

## 8. Known limitations

One point per district (a representative point inside it) unless the caller gives coordinates; Nepal's
terrain makes one grid cell a poor summary of a whole district. GloFAS may pick the wrong river for a place.
CAMS misses valley inversions and local burning. No station or official data is connected. Rules are
indicative and not validated against any dataset (repo decision 012).
