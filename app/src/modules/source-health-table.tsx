"use client";

import Link from "next/link";
import { INTEGRATION_LABEL, SOURCES } from "@/core/sources";
import { KindBadge } from "@/components/ui/kind-badge";
import { useApi } from "@/lib/use-api";
import type { SourceRuntime, SourcesResponse } from "@/lib/api-types";
import { formatTime } from "@/lib/format";
import { cn } from "@/lib/cn";

const RUNTIME_LABEL: Record<SourceRuntime["status"], string> = {
  operational: "Responding",
  degraded: "Errors",
  down: "Paused (failing)",
  unknown: "Not asked yet",
  not_connected: "Not connected",
};

/** Source status from the registry joined with runtime health (/api/sources). */
export function SourceHealthTable({ limit }: { limit?: number }) {
  const { data, status, error } = useApi<SourcesResponse>("/api/sources");
  const runtime = new Map(data?.sources.map((s) => [s.id, s.runtime]) ?? []);
  const ordered = [...SOURCES].sort((a, b) => Number(b.integration === "operational") - Number(a.integration === "operational"));
  const rows = limit ? ordered.slice(0, limit) : ordered;
  return (
    <div className="-mx-4 overflow-x-auto">
      {status === "error" && <p className="px-4 pb-2 text-small text-danger">Runtime status unavailable: {error}</p>}
      <table className="w-full min-w-[34rem] border-collapse text-small">
        <thead>
          <tr className="border-y border-line bg-surface-2 text-left text-micro text-ink-3">
            <th scope="col" className="px-4 py-2 font-medium">Source</th>
            <th scope="col" className="px-2 py-2 font-medium">Kind</th>
            <th scope="col" className="px-2 py-2 font-medium">Integration</th>
            <th scope="col" className="px-4 py-2 font-medium">Last success</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((s) => {
            const rt = runtime.get(s.id);
            const st = rt?.status ?? (status === "loading" ? undefined : "unknown");
            return (
              <tr key={s.id} className="border-b border-line last:border-b-0">
                <th scope="row" className="px-4 py-2 text-left font-normal">
                  <Link href={`/methodology#source-${s.id}`} className="font-medium text-ink hover:text-accent hover:underline">
                    {s.name}
                  </Link>
                  <span className="block text-micro text-ink-3">{s.gives}</span>
                </th>
                <td className="px-2 py-2">
                  <span className="flex flex-wrap gap-1">
                    {s.kinds.map((k) => (
                      <KindBadge key={k} kind={k} compact />
                    ))}
                  </span>
                </td>
                <td className="px-2 py-2">
                  <span className="block font-mono text-micro text-ink-2">{INTEGRATION_LABEL[s.integration]}</span>
                  {st && (
                    <span className={cn("inline-flex items-center gap-1.5 whitespace-nowrap font-mono text-micro", st === "operational" ? "text-positive" : st === "degraded" || st === "down" ? "text-warning" : "text-ink-3")} title={rt?.lastError ?? rt?.note}>
                      <span aria-hidden="true" className={cn("size-1.5 rounded-full", st === "operational" ? "bg-positive" : st === "degraded" || st === "down" ? "bg-warning" : "border border-ink-3")} />
                      {RUNTIME_LABEL[st]}
                    </span>
                  )}
                </td>
                <td className="px-4 py-2 font-mono text-micro text-ink-2">{rt?.lastSuccessAt ? formatTime(rt.lastSuccessAt) : "none yet"}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
