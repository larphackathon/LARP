import { useId } from "react";
import { MAP_RECORD_TYPES, type MapRecordType } from "@/core/sachet-map";
import type { RiskLevel } from "@/core/sachet";

/**
 * One set of shapes for map markers (drawn on a canvas for MapLibre) and their legend (SVG), so the legend
 * always matches the map. Shape carries the record type; an amber ring marks DEMO records; patterns carry
 * the district risk level. Colour only reinforces these (WCAG 1.4.1).
 */

type Shape = (typeof MAP_RECORD_TYPES)[MapRecordType]["shape"];

/** 20×20 paths. Hollow shapes are drawn with a white fill and a thick outline. */
const PATH: Record<Shape, { d: string; filled: boolean }> = {
  "circle-filled": { d: "M3.5 10a6.5 6.5 0 1 0 13 0a6.5 6.5 0 1 0 -13 0Z", filled: true },
  "circle-hollow": { d: "M3.5 10a6.5 6.5 0 1 0 13 0a6.5 6.5 0 1 0 -13 0Z", filled: false },
  square: { d: "M4 4h12v12H4Z", filled: true },
  "triangle-filled": { d: "M10 3L17 16H3Z", filled: true },
  diamond: { d: "M10 2.5L17.5 10L10 17.5L2.5 10Z", filled: false },
  "triangle-hollow": { d: "M10 3L17 16H3Z", filled: false },
  pentagon: { d: "M10 2.5L17.5 8L14.6 17H5.4L2.5 8Z", filled: true },
};

/** Marker colours (map paint needs literal colours; the same values as the light-theme tokens). */
export const RECORD_COLOR: Record<MapRecordType, string> = {
  verified_report: "#1f3640",
  unverified_report: "#1f3640",
  historical_record: "#5a4a86",
  observation: "#20604f",
  model_estimate: "#1d5c75",
  forecast: "#1d5c75",
  official_warning: "#a3201b",
};
const DEMO_RING = "#c98a16";

export const iconName = (type: MapRecordType, demo: boolean) => `sachet-${type}${demo ? "-demo" : ""}`;

/** Draws one marker icon at 2× for MapLibre's addImage. */
export function markerImage(type: MapRecordType, demo: boolean): ImageData | null {
  const size = 48; // 24 css px at pixelRatio 2
  const c = document.createElement("canvas");
  c.width = size;
  c.height = size;
  const ctx = c.getContext("2d");
  if (!ctx) return null;
  const p = PATH[MAP_RECORD_TYPES[type].shape];
  if (demo) {
    ctx.beginPath();
    ctx.arc(24, 24, 21, 0, Math.PI * 2);
    ctx.fillStyle = "#fff7e6";
    ctx.fill();
    ctx.lineWidth = 3;
    ctx.setLineDash([5, 3]);
    ctx.strokeStyle = DEMO_RING;
    ctx.stroke();
    ctx.setLineDash([]);
  }
  ctx.save();
  ctx.translate(4, 4);
  ctx.scale(2, 2);
  const path = new Path2D(p.d);
  ctx.fillStyle = p.filled ? RECORD_COLOR[type] : "#ffffff";
  ctx.fill(path);
  ctx.lineWidth = p.filled ? 1.2 : 2.2;
  ctx.strokeStyle = p.filled ? "#ffffff" : RECORD_COLOR[type];
  ctx.stroke(path);
  if (p.filled) {
    ctx.lineWidth = 0.6;
    ctx.strokeStyle = RECORD_COLOR[type];
    ctx.stroke(path);
  }
  ctx.restore();
  return ctx.getImageData(0, 0, size, size);
}

/** Legend symbol: the same path as the map marker. */
export function RecordSymbol({ type, demo = false, size = 18 }: { type: MapRecordType; demo?: boolean; size?: number }) {
  const p = PATH[MAP_RECORD_TYPES[type].shape];
  return (
    <svg width={size} height={size} viewBox="0 0 20 20" aria-hidden="true" className="shrink-0">
      {demo && <circle cx="10" cy="10" r="9" fill="#fff7e6" stroke={DEMO_RING} strokeWidth="1.4" strokeDasharray="2.4 1.4" />}
      <path d={p.d} transform={demo ? "translate(2.5 2.5) scale(0.75)" : undefined} fill={p.filled ? RECORD_COLOR[type] : "#ffffff"} stroke={RECORD_COLOR[type]} strokeWidth={p.filled ? 0.8 : 2} />
    </svg>
  );
}

// ---------- district risk patterns ----------

export const RISK_FILL: Record<RiskLevel, string> = {
  insufficient_data: "#6b787d",
  low: "#2b7a68",
  moderate: "#8a6a00",
  high: "#b5521b",
  critical: "#a3201b",
};

/** Line pattern per level: more lines = higher level, so the fill reads without colour. */
const PATTERN_LINES: Record<RiskLevel, { spacing: number; cross: boolean } | null> = {
  insufficient_data: null,
  low: { spacing: 16, cross: false },
  moderate: { spacing: 8, cross: false },
  high: { spacing: 8, cross: true },
  critical: { spacing: 5, cross: true },
};

export const patternName = (level: RiskLevel) => `sachet-risk-${level}`;

export function patternImage(level: RiskLevel): ImageData | null {
  const spec = PATTERN_LINES[level];
  if (!spec) return null;
  const size = 32;
  const c = document.createElement("canvas");
  c.width = size;
  c.height = size;
  const ctx = c.getContext("2d");
  if (!ctx) return null;
  ctx.strokeStyle = RISK_FILL[level];
  ctx.globalAlpha = 0.8;
  ctx.lineWidth = 2;
  for (let o = -size; o < size * 2; o += spec.spacing * 2) {
    ctx.beginPath();
    ctx.moveTo(o, size);
    ctx.lineTo(o + size, 0);
    ctx.stroke();
    if (spec.cross) {
      ctx.beginPath();
      ctx.moveTo(o, 0);
      ctx.lineTo(o + size, size);
      ctx.stroke();
    }
  }
  return ctx.getImageData(0, 0, size, size);
}

/** Legend swatch with the same pattern as the map fill. */
export function RiskSwatch({ level, assessed = true, size = 18 }: { level: RiskLevel | "not_assessed" | "expired"; assessed?: boolean; size?: number }) {
  const uid = useId().replace(/[^a-zA-Z0-9]/g, "");
  if (level === "not_assessed" || level === "expired" || !assessed)
    return (
      <svg width={size} height={size} viewBox="0 0 18 18" aria-hidden="true" className="shrink-0">
        <rect x="1" y="1" width="16" height="16" fill="none" stroke="#6b787d" strokeWidth="1.2" strokeDasharray={level === "expired" ? "1.5 1.5" : "3 2"} />
      </svg>
    );
  const spec = PATTERN_LINES[level];
  const id = `sw-${level}-${uid}`;
  const step = spec ? spec.spacing / 2 : 0;
  return (
    <svg width={size} height={size} viewBox="0 0 18 18" aria-hidden="true" className="shrink-0">
      {spec && (
        <defs>
          <pattern id={id} width={step * 2} height={step * 2} patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
            <line x1="0" y1="0" x2="0" y2={step * 2} stroke={RISK_FILL[level]} strokeWidth="1.4" />
            {spec.cross && <line x1="0" y1="0" x2={step * 2} y2="0" stroke={RISK_FILL[level]} strokeWidth="1.4" />}
          </pattern>
        </defs>
      )}
      <rect x="1" y="1" width="16" height="16" fill={RISK_FILL[level]} fillOpacity={level === "insufficient_data" ? 0.25 : 0.18} stroke={RISK_FILL[level]} strokeWidth="1.2" />
      {spec && <rect x="1" y="1" width="16" height="16" fill={`url(#${id})`} />}
    </svg>
  );
}
