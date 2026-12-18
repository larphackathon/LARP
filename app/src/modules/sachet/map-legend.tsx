import { MAP_RECORD_TYPES, type MapRecordType } from "@/core/sachet-map";
import { RISK_LEVEL_META, type RiskLevel } from "@/core/sachet";
import { RecordSymbol, RiskSwatch } from "./map-symbols";

const RISK_ROWS: RiskLevel[] = ["critical", "high", "moderate", "low", "insufficient_data"];
const RECORD_ROWS: MapRecordType[] = ["verified_report", "unverified_report", "historical_record", "forecast", "model_estimate", "observation", "official_warning"];

/**
 * Map legend in plain words. Every entry pairs a shape or pattern with a label, so nothing depends on colour.
 * Written for someone who has not read the architecture.
 */
export function MapLegend() {
  return (
    <div className="grid grid-cols-1 gap-4 text-small sm:grid-cols-2">
      <section aria-labelledby="lg-risk">
        <h3 id="lg-risk" className="font-medium text-ink">
          District fill: Sachet&apos;s latest estimate
        </h3>
        <p className="text-micro text-ink-3">More lines mean a higher level. A system estimate, not an official warning.</p>
        <ul className="mt-1.5 flex flex-col gap-1">
          {RISK_ROWS.map((l) => (
            <li key={l} className="flex items-center gap-2">
              <RiskSwatch level={l} />
              <span className="text-ink-2">
                {RISK_LEVEL_META[l].label}
                {l === "low" && <span className="text-ink-3"> (not a safety guarantee)</span>}
                {l === "insufficient_data" && <span className="text-ink-3"> (assessed, but inputs missing)</span>}
              </span>
            </li>
          ))}
          <li className="flex items-center gap-2">
            <RiskSwatch level="not_assessed" />
            <span className="text-ink-2">
              No fill: not assessed yet, or the assessment expired. <span className="text-ink-3">Never read as low concern.</span>
            </span>
          </li>
        </ul>
      </section>
      <section aria-labelledby="lg-records">
        <h3 id="lg-records" className="font-medium text-ink">
          Markers: what kind of record
        </h3>
        <p className="text-micro text-ink-3">The shape tells you how a record was produced.</p>
        <ul className="mt-1.5 flex flex-col gap-1">
          {RECORD_ROWS.map((t) => (
            <li key={t} className="flex items-center gap-2">
              <RecordSymbol type={t} />
              <span className="text-ink-2">
                <span className="text-ink">{MAP_RECORD_TYPES[t].label}</span>: {MAP_RECORD_TYPES[t].legend}
              </span>
            </li>
          ))}
          <li className="flex items-center gap-2">
            <RecordSymbol type="verified_report" demo />
            <span className="text-ink-2">
              <span className="text-ink">Dashed amber ring: DEMO</span>. A fictional record for demonstration, never a real event
            </span>
          </li>
          <li className="flex items-center gap-2">
            <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true" className="shrink-0">
              <path d="M2 14 L16 4" className="stroke-accent" strokeWidth="3" strokeLinecap="round" />
            </svg>
            <span className="text-ink-2">Solid line with A and B markers: a manual route you drew (straight lines, not roads)</span>
          </li>
        </ul>
      </section>
    </div>
  );
}
