/**
 * Indicators the dashboard shows until the topic loader (Phase 1) chooses them per topic.
 * Air-quality codes prefer OpenAQ stations and fall back to the CAMS model (labelled Modelled).
 */
export const CONDITION_INDICATORS = [
  "temperature_2m",
  "relative_humidity_2m",
  "surface_pressure",
  "wind_speed_10m",
  "wind_direction_10m",
  "pm25",
  "pm10",
  "no2",
  "o3",
  "european_aqi",
] as const;

/** The headline strip: one per family where a source is operational. */
export const HEADLINE_INDICATORS = ["temperature_2m", "relative_humidity_2m", "wind_speed_10m", "pm25"] as const;
