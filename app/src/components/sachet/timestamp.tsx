import { cn } from "@/lib/cn";
import { formatTime } from "@/lib/format";

/** Nepal Time (UTC+05:45). Sachet places are all in Nepal, so times display in this zone. */
export const NEPAL_TZ = "Asia/Kathmandu";

/**
 * A time, shown in Nepal Time with the UTC value on hover. `label` says which time it is
 * (Valid, Issued, Reported, Retrieved) because those are never interchangeable.
 */
export function Timestamp({ iso, label, dateOnly, className }: { iso: string | null; label?: string; dateOnly?: boolean; className?: string }) {
  return (
    <span className={cn("font-mono text-micro text-ink-3", className)}>
      {label && <span className="text-ink-2">{label} </span>}
      {iso ? (
        <time dateTime={iso} title={`${iso} (UTC)`}>
          {formatTime(iso, NEPAL_TZ, !dateOnly)}
        </time>
      ) : (
        "not recorded"
      )}
    </span>
  );
}
