---
name: agricultural-intelligence
description: Use when working on farming or agriculture features or analysis - rainfall for crops, soil moisture, soil properties, irrigation need, evapotranspiration, agricultural drought, frost or heat stress, growing degree days, NDVI or other vegetation indices, crop calendars, or crop-specific advice for rice, wheat, maize or other crops.
---

# Agricultural intelligence

Turn weather and soil data into crop-relevant information without pretending to be a local agronomist.

## Know what the soil and crop data really is

| Data | Typical source | Kind |
| --- | --- | --- |
| Soil moisture from a probe or station | In-situ networks | `observed` |
| Soil moisture from Open-Meteo, ERA5-Land | Land-surface model | `modelled` |
| Soil moisture from satellite (SMAP, SMOS) | Retrieval, top few cm only | `observed` (satellite), coarse resolution |
| Soil properties from SoilGrids | Machine-learning predictions at 250 m | `modelled` (predicted, with its own uncertainty layers) |
| NDVI and other vegetation indices | Sentinel-2, MODIS, Landsat | `observed` (satellite), cloud-affected |
| Reference evapotranspiration (ET0) | FAO-56 Penman-Monteith from weather data | derived; mark `modelled` with the method |

Check each source's licence and coverage with `climate-data-research` before use; sources not in
`docs/data-sources.md` are not verified yet. Satellite and Earth Engine processing runs as batch jobs only.

## Methods (cite the method in code and UI)

- **Growing degree days:** GDD = max(0, (Tmax + Tmin) / 2 − Tbase) per day, summed. Base and upper cut-off
  temperatures are crop- and variety-specific, and several calculation variants exist. State the base, cap
  and variant, and cite the agronomic source.
- **Crop water need:** ETc = Kc × ET0 (FAO-56). Kc depends on crop and growth stage. Irrigation need also
  depends on effective rainfall, soil water holding capacity and irrigation method.
- **Agricultural drought:** distinguish meteorological (rain deficit, e.g. SPI), agricultural (soil moisture
  and crop stress) and hydrological drought. Use a named index over a stated baseline.
- **Frost and heat stress:** thresholds depend on crop and growth stage (flowering is often the most
  sensitive). Cite them per crop; never use one threshold for all crops.
- **NDVI:** (NIR − Red) / (NIR + Red). Compare against the same place and season in earlier years, mask
  clouds, and remember low NDVI can mean bare soil, harvest or stress.

## Recommendations

1. Make every recommendation conditional on crop, growth stage, soil type, location and date, and show those
   inputs. If any is unknown, say what is missing instead of guessing.
2. Separate the evidence ("modelled soil moisture in the top 7 cm is below the 10th percentile for this
   week") from the interpretation ("conditions may stress maize at tasselling").
3. Label AI-generated advice as `ai_interpretation` with cited records, and show a visible note that it does
   not replace local agricultural extension officers or agronomists. Link the relevant national or regional
   advisory service where one exists.
4. Never give pesticide doses, fertiliser rates or financial advice.

## Before you finish

Validate inputs with `climate-data-validation`. Combine with weather and hazard data via
`climate-risk-assessment`. Check thresholds, formulas and claims with
`climate-science-and-source-verification`.
