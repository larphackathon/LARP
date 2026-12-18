"use client";

import Link from "next/link";
import { useApi } from "@/lib/use-api";
import type { SourcesResponse } from "@/lib/api-types";
import { cn } from "@/lib/cn";

/**
 * Honest source count in the header: how many integrated sources answered their last request
 * in this server process. "Not checked yet" until a page has asked for data. Never says "live".
 */
export function EvidenceStatus({ className }: { className?: string }) {
  const { status, data } = useApi<SourcesResponse>("/api/sources");
  const integrated = data?.sources.filter((s) => s.integration === "operational") ?? [];
  const ok = integrated.filter((s) => s.runtime?.status === "operational").length;
  const failing = integrated.filter((s) => s.runtime?.status === "degraded" || s.runtime?.status === "down").length;
  const label = status !== "ready" ? "Sources…" : failing ? `${failing} source${failing > 1 ? "s" : ""} failing` : `${ok}/${integrated.length} sources responding`;
  return (
    <Link
      href="/methodology#sources"
      className={cn(
        "inline-flex h-9 items-center gap-2 rounded-control border px-3 font-mono text-micro transition-colors",
        failing ? "border-warning/40 bg-warning-soft text-warning hover:border-warning" : "border-line bg-surface text-ink-2 shadow-card hover:border-line-strong hover:text-ink",
        className,
      )}
      title="Integrated sources that answered their most recent request on this server. Sources not asked yet are not counted as responding."
    >
      <span aria-hidden="true" className={cn("size-2 rounded-full", failing ? "bg-warning" : ok ? "bg-positive" : "border border-ink-3")} />
      <span>{label}</span>
      <span className="sr-only">Open data sources.</span>
    </Link>
  );
}
