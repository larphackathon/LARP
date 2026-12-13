---
name: climate-risk-assessment
description: Use when a task combines weather, air-quality and agricultural evidence - cross-domain risk summaries, hotspot detection, comparing current conditions with history, insight rules, alerts, or any statement linking one environmental factor to another, such as heat and ozone, drought and crop stress, or burning and PM2.5.
---

# Climate risk assessment

Join evidence across the three domains carefully, and label every conclusion by how well it is supported.

## Procedure

1. **State the question and scope.** Place, period, indicators, and the decision the answer supports.
2. **Gather records per domain** through the existing services (`app/src/services/` when present:
   `climate.ts`, `analysis.ts`, `insights.ts`). Do not fetch providers from new code paths.
3. **Validate and align.** Run `climate-data-validation`. Put series on the same time zone, temporal
   resolution and period before comparing. Never merge records of different kinds into one number.
4. **Compare with history.** Use a stated baseline from the same source and kind (percentile or anomaly
   against a named period). "Unusual" needs a threshold, a baseline and a source.
5. **Combine.** Prefer simple, explainable rules (documented in `app/src/services/methods.ts` when present)
   over opaque scores. If a combined index is used, it needs a published method; no invented weights, and no
   confidence score unless a reviewed method produces one.
6. **Grade each conclusion** with one of the labels below and show the label in the UI or answer.
7. **Report gaps.** Missing domains, thin station coverage and stale data reduce what can be said; say so.

## Evidence labels

| Label | Meaning | Example wording |
| --- | --- | --- |
| Measured | Directly shown by observed records | "PM2.5 at 3 stations exceeded 75 ug/m3 for 48 h" |
| Modelled | Shown by model or forecast records | "The forecast shows 3 days above 35 °C" |
| Supported association | Co-occurrence shown in this data, with a cited mechanism from literature | "Ozone tends to rise on hot, sunny days (cite)" |
| Hypothesis | Plausible, not shown by this data | "Crop-residue burning may contribute; no fire or source data checked" |
| Unknown | Not enough data | "No soil moisture data for this district" |

## Causation

Correlation in our data never establishes causation. Write "coincides with" or "is associated with", cite a
peer-reviewed or agency source for any mechanism, and list obvious confounders (season, weather, time of day,
station changes). Pearson r on a handful of points is not evidence; state n and the period.

## Hotspots

A hotspot needs: the indicator, the threshold and its source, the period, the number of stations or cells
behind it, and how it compares with surrounding areas. One station is a "high reading", not a hotspot.

## Output

A short summary per place: conditions by domain (each with kind and valid time), the graded conclusions, the
gaps, and links to official warning or advisory services. AI-written summaries are `ai_interpretation`
records citing the record IDs they used.
