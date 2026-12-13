import { DATA_KINDS, type DisplayKind } from "@/core/data-kinds";
import { cn } from "@/lib/cn";

const KIND_COLOR: Record<DisplayKind, string> = {
  observed: "text-kind-observed",
  historical: "text-kind-historical",
  modelled: "text-kind-modelled",
  forecast: "text-kind-forecast",
  ai_interpretation: "text-kind-ai",
  unavailable: "text-kind-unavailable",
};

/** Shape-coded mark for a data kind. Shape carries the meaning; colour only reinforces it. */
export function KindGlyph({ kind, size = 10, className }: { kind: DisplayKind; size?: number; className?: string }) {
  const g = DATA_KINDS[kind].glyph;
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 10 10"
      aria-hidden="true"
      className={cn("shrink-0", KIND_COLOR[kind], className)}
    >
      {g === "dot" && <circle cx="5" cy="5" r="4.2" fill="currentColor" />}
      {g === "square" && <rect x="1" y="1" width="8" height="8" fill="currentColor" />}
      {g === "half" && (
        <>
          <circle cx="5" cy="5" r="3.9" fill="none" stroke="currentColor" strokeWidth="1.3" />
          <path d="M5 1.1 A3.9 3.9 0 0 0 5 8.9 Z" fill="currentColor" />
        </>
      )}
      {g === "ring" && (
        <circle cx="5" cy="5" r="3.9" fill="none" stroke="currentColor" strokeWidth="1.4" strokeDasharray="2 1.4" />
      )}
      {g === "diamond" && (
        <path d="M5 0.8 L9.2 5 L5 9.2 L0.8 5 Z" fill="none" stroke="currentColor" strokeWidth="1.4" />
      )}
      {g === "slash" && (
        <>
          <circle cx="5" cy="5" r="3.9" fill="none" stroke="currentColor" strokeWidth="1.2" />
          <path d="M2.3 7.7 L7.7 2.3" stroke="currentColor" strokeWidth="1.2" />
        </>
      )}
    </svg>
  );
}

/** Climate indicator badge: the data kind as glyph plus text. Required next to every value. */
export function KindBadge({ kind, className, compact = false }: { kind: DisplayKind; className?: string; compact?: boolean }) {
  const def = DATA_KINDS[kind];
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 whitespace-nowrap rounded-badge border border-line bg-surface-2 font-mono text-micro text-ink-2",
        compact ? "px-1 py-px" : "px-1.5 py-0.5",
        className,
      )}
      title={def.meaning}
    >
      <KindGlyph kind={kind} />
      {def.label}
    </span>
  );
}

/** Marks anything rendered from sample data. Never omit it from sample content. */
export function SampleBadge({ className }: { className?: string }) {
  return (
    <span
      className={cn(
        "inline-flex items-center whitespace-nowrap rounded-badge border border-warning/40 bg-warning-soft px-1.5 py-0.5 font-mono text-micro font-medium text-warning",
        className,
      )}
    >
      Sample data
    </span>
  );
}
