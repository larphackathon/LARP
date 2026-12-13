---
name: climate-science-and-source-verification
description: Use when writing or reviewing any scientific claim, formula, threshold, unit conversion, method note, info panel, AI prompt or answer, citation, accuracy figure or health or agronomic statement about weather, air quality, farming or climate change, or when a statement sounds certain without a cited source.
---

# Climate science and source verification

Every scientific statement in code, docs, UI text or AI output is traceable to a credible source and worded
no more strongly than that source allows.

## Procedure for each claim

1. **Find the claim.** Numbers, thresholds, formulas, causal statements, health or crop advice, accuracy
   figures, "record", "unprecedented", "caused by".
2. **Find the primary source.** Agency guidance (WMO, WHO, national met and environment agencies, FAO),
   IPCC assessment reports, peer-reviewed papers, provider documentation. Fetch it now; do not cite from
   memory. A news article or blog points you to the source; it is not the source.
3. **Check it matches.** Same quantity, unit, averaging period, region, period and version. Breakpoints,
   guidelines and baselines get revised; use the current version and record its date.
4. **Calibrate the wording.** Match the source's confidence (IPCC calibrated language such as "likely" has a
   defined meaning; use it only as the source does). Separate measured, modelled, associated and
   hypothesised.
5. **Cite it** next to the claim: in code as a comment with URL and version, in UI as a link, in docs as a
   link with check date, in AI answers as record IDs or links.
6. **If you cannot verify it,** remove it or mark it "not verified". Never invent a reference, DOI, figure or
   quote.

## Units and formulas

- Check dimensions on both sides of every formula. Check UCUM codes (`Cel`, `mm`, `ug/m3`, `%`, `hPa`, `m/s`).
- Gas ppb to µg/m³ depends on molecular weight, temperature and pressure; state the reference conditions.
- Daily means from Tmax and Tmin are an approximation of a 24-hour mean; say which you use.
- Write each method in `app/src/services/methods.ts` (when present) with what it computes, inputs,
  assumptions, missing-data handling, limits and a reference.

## Accuracy and uncertainty

- No universal accuracy claim. Accuracy is reported per task, against a named validation dataset, with the
  period and metric (decision 012).
- Uncertainty comes only from a provider field or a documented, reviewed method. No made-up confidence scores.

## AI output

AI answers cite the provenance record IDs they used, state the data kind, say "no reliable data available"
when tools return nothing, and are stored as `ai_interpretation`. Every number in an answer must appear in a
cited record (`docs/ai-providers.md`). Prompt files under `src/ai/prompts/` carry citations for any
scientific instruction they contain.

## Red flags

| You see | Do |
| --- | --- |
| A threshold with no source | Find the source or remove it |
| "Causes", "due to", "proves" from a correlation | Rewrite as association and cite a mechanism, or mark hypothesis |
| A figure that looks rounded or familiar from memory | Fetch and confirm |
| A citation you have not opened in this session | Open it or drop it |
| "Live" on data older than its update frequency | Change to stale |
