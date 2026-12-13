"use client";

import { formatTime, formatValue } from "@/lib/format";
import { AskAssistantButton } from "@/components/ui/ask-assistant";
import { KindBadge } from "@/components/ui/kind-badge";
import type { Hotspot, HotspotsResponse } from "./map-types";

const UNIT: Record<string, string> = { Cel: "°C", mm: "mm", "ug/m3": "µg/m³" };
const RING: Record<string, string> = { heat_forecast: "#c4532a", heavy_rain_forecast: "#2f6db0", pm25_who: "#6b3a5a" };

export function HotspotList({ data, selected, onSelect }: { data: HotspotsResponse; selected: string | null; onSelect: (h: Hotspot) => void }) {
  return (
    <div className="space-y-3">
      {data.hotspots.length === 0 ? (
        <p className="text-small text-ink-2">No rule flagged any sample point in the latest data.</p>
      ) : (
        <ul className="divide-y divide-line rounded-control border border-line">
          {data.hotspots.map((h) => (
            <li key={h.id}>
              <button
                type="button"
                onClick={() => onSelect(h)}
                aria-pressed={selected === h.id}
                className="flex w-full items-start gap-2.5 px-2.5 py-2 text-left hover:bg-surface-2 aria-pressed:bg-accent-soft"
              >
                <span className="mt-1 inline-block size-3 shrink-0 rounded-full border-[2.5px] bg-transparent" style={{ borderColor: RING[h.rule.id] ?? "#444" }} aria-hidden="true" />
                <span className="min-w-0">
                  <span className="block text-small font-medium text-ink">{h.rule.name}</span>
                  <span className="block text-micro text-ink-3">
                    {h.location.name} · peak {formatValue(h.measurement.peak)} {UNIT[h.measurement.unit] ?? h.measurement.unit} · {h.points.length} point{h.points.length > 1 ? "s" : ""}
                  </span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
      <details className="text-micro text-ink-3">
        <summary className="cursor-pointer text-ink-2">Which rules ran ({data.rules.filter((r) => r.status !== "not_run").length} of {data.rules.length})</summary>
        <ul className="mt-1 space-y-1">
          {data.rules.map((r) => (
            <li key={r.id}>
              <span className="font-medium text-ink-2">{r.name}</span>:{" "}
              {r.status === "flagged" ? `flagged (checked ${r.checkedPoints} points)` : r.status === "nothing_flagged" ? `nothing flagged (checked ${r.checkedPoints} points)` : `not run. ${r.reason ?? ""}`}
            </li>
          ))}
        </ul>
      </details>
      <p className="text-micro text-ink-3">
        Screening by fixed thresholds on {data.sampling}. A flag is not a warning and does not say why a value is high. Data retrieved {formatTime(data.retrievedAt)}.
      </p>
    </div>
  );
}

/** The ten facts every hotspot must carry (Prompt 05, section 4). */
export function HotspotDetail({ h }: { h: Hotspot }) {
  const rows: [string, React.ReactNode][] = [
    ["Location", `${h.location.name} (centre ${h.location.lat.toFixed(2)}°, ${h.location.lon.toFixed(2)}°)`],
    ["Area", `${h.points.length} flagged sample point${h.points.length > 1 ? "s" : ""}: ${h.points.map((p) => `${p.lat.toFixed(1)}°, ${p.lon.toFixed(1)}° (${formatValue(p.value)})`).join("; ")}`],
    ["Indicator", h.indicator.name],
    ["Measurement", `${h.measurement.detail}${h.measurement.level ? ` ${h.measurement.level}.` : ""}`],
    ["Period", `${h.period.from.slice(0, 10)} to ${h.period.to.slice(0, 10)} (UTC)`],
    ["Source", `${h.source.attribution}, dataset ${h.source.datasetId}`],
    ["Method", `${h.rule.method} Rule ${h.rule.id} v${h.rule.version}. Threshold basis: ${h.rule.threshold.basis}`],
    ["Resolution", h.resolution],
    ["Freshness", `Retrieved ${formatTime(h.freshness.retrievedAt)}${h.freshness.stale ? "; marked stale" : ""}`],
    [
      "Limits",
      <ul key="l" className="list-disc space-y-0.5 pl-4">
        {h.limitations.map((x) => (
          <li key={x}>{x}</li>
        ))}
      </ul>,
    ],
  ];
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-2">
        <p className="text-h3 font-semibold text-ink">{h.rule.name}</p>
        <KindBadge kind={h.kind} compact />
      </div>
      <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1.5 text-small">
        {rows.map(([k, v]) => (
          <div key={k} className="contents">
            <dt className="text-ink-3">{k}</dt>
            <dd className="text-ink-2">{v}</dd>
          </div>
        ))}
      </dl>
      {h.rule.threshold.reference && (
        <a href={h.rule.threshold.reference} target="_blank" rel="noreferrer" className="text-micro text-accent underline">
          Threshold reference
        </a>
      )}
      <p className="font-mono text-micro text-ink-3">Evidence records: {h.evidence.join(", ")}</p>
      <AskAssistantButton
        label="Ask about this hotspot"
        question="Explain this hotspot: what was measured, how reliable is it, and what does it mean (and not mean) for people in the area?"
        context={() => ({
          type: "hotspot",
          page: "/geographic",
          title: `${h.rule.name}, ${h.location.name}`,
          data: { rule: h.rule, location: h.location, points: h.points.slice(0, 8), indicator: h.indicator, measurement: h.measurement, period: h.period, source: h.source, kind: h.kind, resolution: h.resolution, freshness: h.freshness, limitations: h.limitations, evidence: h.evidence.slice(0, 8) },
        })}
      />
    </div>
  );
}
