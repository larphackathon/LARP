import { RISK_LEVEL_META, type RiskLevel } from "@/core/sachet";
import { cn } from "@/lib/cn";

const COLOR: Record<RiskLevel, string> = {
  insufficient_data: "text-risk-insufficient",
  low: "text-risk-low",
  moderate: "text-risk-moderate",
  high: "text-risk-high",
  critical: "text-risk-critical",
};

/**
 * Four-bar meter: the number of filled bars carries the level, so it reads without colour.
 * Insufficient data is a dashed empty frame, never zero bars of "low".
 */
export function RiskGlyph({ level, size = 14, className }: { level: RiskLevel; size?: number; className?: string }) {
  const bars = RISK_LEVEL_META[level].bars;
  return (
    <svg width={size} height={size} viewBox="0 0 14 14" aria-hidden="true" className={cn("shrink-0", COLOR[level], className)}>
      {level === "insufficient_data" ? (
        <rect x="1" y="1" width="12" height="12" rx="1.5" fill="none" stroke="currentColor" strokeWidth="1.3" strokeDasharray="2 1.6" />
      ) : (
        [0, 1, 2, 3].map((i) => (
          <rect
            key={i}
            x={1 + i * 3.25}
            y={10 - i * 3}
            width="2.4"
            height={3 + i * 3}
            rx="0.5"
            fill={i < bars ? "currentColor" : "none"}
            stroke="currentColor"
            strokeWidth="0.9"
          />
        ))
      )}
    </svg>
  );
}

/** Risk level as glyph plus words. Use the long label wherever space allows ("Low concern", never "Safe"). */
export function RiskBadge({ level, short = false, className }: { level: RiskLevel; short?: boolean; className?: string }) {
  const m = RISK_LEVEL_META[level];
  return (
    <span
      className={cn("inline-flex items-center gap-1.5 whitespace-nowrap rounded-badge border border-line bg-surface-2 px-1.5 py-0.5 text-small font-medium text-ink", className)}
      title={m.meaning}
    >
      <RiskGlyph level={level} />
      {short ? m.short : m.label}
    </span>
  );
}
