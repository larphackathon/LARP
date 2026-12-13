---
name: air-quality-intelligence
description: Use when working on air quality or AQI features or analysis - PM2.5, PM10, NO2, O3, SO2, CO, monitoring stations, AQI scales and categories, pollution hotspots, trends or health messaging - including the AQI dashboard, station maps, OpenAQ or CAMS data and air-quality answers from the AI assistant.
---

# Air-quality intelligence

Keep concentrations, indices and health advice separate, and always say which standard, which station and
which time.

## Concentration is not AQI

- A **concentration** is a measurement: PM2.5 in `ug/m3`, a gas in `ug/m3` or ppb, with an averaging period
  (1 hour, 8 hours, 24 hours).
- An **AQI** is a unitless index computed from concentrations with one agency's breakpoints and averaging
  rules. US EPA AQI, India's National AQI, the European Air Quality Index, China's AQI and others use
  different breakpoints, pollutants, averaging periods and category names. The same air gets different
  numbers on different scales.

Rules:

1. Store and display the concentration as the primary value. Show an AQI only with the scale named
   ("US EPA AQI 152").
2. Compute an AQI only from the official breakpoint table of that scale, fetched from the agency's own page
   and cited in the code with the table's version or date. Breakpoints get revised (US EPA revised PM2.5 in
   2024), so never type them from memory.
3. Respect averaging. Do not feed a 1-hour PM2.5 reading into a 24-hour breakpoint table without the method
   the agency specifies (e.g. EPA NowCast) and a label saying so.
4. Never mix scales on one map or chart. Converting between scales means going back to concentrations; say so.
5. Compare against WHO 2021 Air Quality Guidelines as guideline levels, not as an AQI.

## Station, time and kind

- OpenAQ station readings are `observed`. Show the station name, provider, distance from the selected place
  and measurement time.
- CAMS / Open-Meteo Air Quality values are `modelled`. When used as a fallback for a missing station, the
  record keeps `modelled` and names what it substitutes for.
- Satellite products (e.g. NO2 columns) measure a column, not ground-level concentration. Never present them
  as a station reading.
- Low-cost sensors and reference monitors have different accuracy. Show the sensor type when the provider
  gives it.

## Suspicious readings

Flag (do not delete): long runs of identical values, zeros or negative values, PM10 lower than PM2.5 at the
same station and time, sudden single-hour spikes, readings older than the update frequency, and stations
whose clock or time zone looks wrong. Use the checks in `climate-data-validation`.

## Comparing places and times

- Compare stations only with the same pollutant, unit and averaging period.
- A "hotspot" claim needs several stations or a documented method, plus the period it covers.
- Seasonal patterns (e.g. winter inversions, crop-residue burning, dust) are hypotheses until supported by
  data; follow `climate-risk-assessment` for causal language.

## Health messaging

Use the category descriptions and advice published by the agency whose scale is shown (or WHO), quoted or
closely paraphrased with a link. No personal medical advice. Point to the national authority for alerts.

## Before you finish

Kind, station or grid, valid time, scale name and attribution (OpenAQ requires attribution, and each upstream
provider's licence applies) appear next to every value. Science claims follow
`climate-science-and-source-verification`.
