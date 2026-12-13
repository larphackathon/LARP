import Link from "next/link";
import { getSource } from "@/core/sources";
import { cn } from "@/lib/cn";

export interface SourceAttributionProps {
  /** Source ids from core/sources.ts */
  sources?: string[];
  /** ISO 8601 UTC time the value describes; omitted when there is no value */
  validTime?: string;
  retrievedAt?: string;
  /** Overrides the source list, e.g. "Sample data generated in the browser" */
  note?: string;
  className?: string;
}

function formatUtc(iso: string) {
  return iso.replace("T", " ").replace(/:\d\d(\.\d+)?Z$/, " UTC");
}

/**
 * The evidence line under every panel: who supplied the data, which time it describes and
 * when it was fetched. Absent values are written out, never left blank.
 */
export function SourceAttribution({ sources = [], validTime, retrievedAt, note, className }: SourceAttributionProps) {
  const names = sources.map((id) => getSource(id)).filter((s) => s !== undefined);
  return (
    <p className={cn("flex flex-wrap gap-x-3 gap-y-0.5 font-mono text-micro text-ink-3", className)}>
      <span>
        <span className="text-ink-2">Source</span>{" "}
        {note ??
          (names.length ? (
            names.map((s, i) => (
              <span key={s.id}>
                {i > 0 && ", "}
                <Link href={`/methodology#source-${s.id}`} className="underline decoration-line-strong underline-offset-2 hover:text-accent">
                  {s.name}
                </Link>
              </span>
            ))
          ) : (
            "none"
          ))}
      </span>
      <span>
        <span className="text-ink-2">Valid</span> {validTime ? formatUtc(validTime) : "no value"}
      </span>
      <span>
        <span className="text-ink-2">Retrieved</span> {retrievedAt ? formatUtc(retrievedAt) : "not fetched"}
      </span>
    </p>
  );
}
