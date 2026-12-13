"use client";

import { useApi } from "@/lib/use-api";
import type { SourcesResponse } from "@/lib/sachet-types";
import { PanelSkeleton } from "@/components/ui/skeleton";
import { ErrorState } from "@/components/ui/states";
import { SourcesTable } from "@/modules/sachet/records";

export function SourceList() {
  const r = useApi<SourcesResponse>("/api/sachet/sources");
  if (r.status === "error")
    return (
      <ErrorState title="Sources could not load" onRetry={r.retry}>
        {r.error}
      </ErrorState>
    );
  if (!r.data) return <PanelSkeleton lines={5} />;
  return <SourcesTable sources={r.data.sources} />;
}
