import Link from "next/link";
import { LIVE_SOURCES } from "@/core/sources";
import { cn } from "@/lib/cn";

/**
 * Honest connection count for the first live sources (decision 010). It reads the source
 * catalogue, so it changes by itself once adapters report "connected".
 */
export function EvidenceStatus({ className }: { className?: string }) {
  const connected = LIVE_SOURCES.filter((s) => s.connection === "connected").length;
  const total = LIVE_SOURCES.length;
  const none = connected === 0;
  return (
    <Link
      href="/methodology#sources"
      className={cn(
        "inline-flex h-8 items-center gap-2 rounded-control border px-2.5 font-mono text-micro transition-colors",
        none
          ? "border-warning/40 bg-warning-soft text-warning hover:border-warning"
          : "border-line-strong bg-surface text-ink-2 hover:text-ink",
        className,
      )}
    >
      <span aria-hidden="true" className={cn("size-1.5 rounded-full", none ? "bg-warning" : "bg-positive")} />
      <span>
        {connected}/{total} live sources
      </span>
      <span className="sr-only">connected. Open data sources.</span>
    </Link>
  );
}
