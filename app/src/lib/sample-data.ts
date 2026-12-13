/**
 * SAMPLE DATA ONLY. Deterministic synthetic series used to preview chart layouts before the
 * Phase 2 adapters exist. Values are unitless, describe no place, and must always be rendered
 * with <SampleBadge /> and the "sample-hatch" pattern. Delete this file once real records flow.
 */
export interface SamplePoint {
  step: number;
  /** "Measured-style" segment (solid line) */
  past: number | null;
  /** "Forecast-style" segment (dashed line) */
  ahead: number | null;
  /** Spread band around the forecast-style segment */
  band: [number, number] | null;
}

export function sampleSeries(length = 30, split = 20): SamplePoint[] {
  return Array.from({ length }, (_, i) => {
    const base = 10 + 4 * Math.sin(i / 4) + 1.5 * Math.sin(i / 1.7);
    const v = Math.round(base * 10) / 10;
    const spread = i >= split ? 0.4 + (i - split) * 0.35 : 0;
    return {
      step: i + 1,
      past: i <= split ? v : null,
      ahead: i >= split ? v : null,
      band: i >= split ? [Math.round((v - spread) * 10) / 10, Math.round((v + spread) * 10) / 10] : null,
    };
  });
}
