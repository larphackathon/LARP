"use client";

import dynamic from "next/dynamic";
import { useState } from "react";
import { useApi } from "@/lib/use-api";
import type { AreaSummary } from "@/lib/sachet-types";
import { Panel } from "@/components/ui/panel";
import { Skeleton } from "@/components/ui/skeleton";
import { EmptyState, ErrorState } from "@/components/ui/states";
import type { AreaCollection } from "./map-canvas";
import { AreaAssessment } from "@/modules/sachet/area-assessment";

const MapCanvas = dynamic(() => import("./map-canvas").then((m) => m.MapCanvas), {
  ssr: false,
  loading: () => <Skeleton className="h-full min-h-[28rem] w-full" />,
});

/** Map container: Nepal's district boundaries from /api/sachet/areas, drawn over OpenFreeMap. */
export function HazardMap() {
  const areas = useApi<AreaCollection>("/api/sachet/areas?level=district&format=geojson");
  const [selected, setSelected] = useState<AreaSummary | null>(null);
  const [basemap, setBasemap] = useState<"loading" | "vector" | "fallback">("loading");

  return (
    <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
      <Panel
        id="map"
        title="Nepal's 77 districts"
        description="Click a district to see what Sachet knows about it. Boundaries are indicative, not an official survey."
        className="xl:col-span-9"
        bodyClassName="p-0"
        footer={
          <p className="font-mono text-micro text-ink-3">
            <span className="text-ink-2">Boundaries</span> nepal-geojson (MIT), simplified · <span className="text-ink-2">Basemap</span>{" "}
            {basemap === "fallback" ? "unavailable, plain background shown" : "OpenFreeMap, © OpenStreetMap contributors"}
          </p>
        }
      >
        <div className="h-[28rem] sm:h-[34rem]">
          {areas.status === "error" ? (
            <ErrorState title="Boundaries could not load" onRetry={areas.retry} className="m-4">
              {areas.error}
            </ErrorState>
          ) : (
            <MapCanvas areas={areas.data} onSelect={setSelected} onBasemap={setBasemap} />
          )}
        </div>
      </Panel>
      <Panel id="area" title={selected ? selected.name : "No district selected"} className="xl:col-span-3">
        {selected ? (
          <dl className="flex flex-col gap-2 text-small">
            <div>
              <dt className="font-mono text-micro text-ink-3">Level</dt>
              <dd className="text-ink">{selected.level}</dd>
            </div>
            <div>
              <dt className="font-mono text-micro text-ink-3">Bounding box</dt>
              <dd className="font-mono text-micro text-ink-2">{selected.bbox?.map((n) => n.toFixed(2)).join(", ") ?? "—"}</dd>
            </div>
            <div>
              <dt className="font-mono text-micro text-ink-3">Hazard assessment</dt>
              <dd className="mt-1">
                <AreaAssessment key={selected.id} areaId={selected.id} />
              </dd>
            </div>
            <div>
              <dt className="font-mono text-micro text-ink-3">Boundary source</dt>
              <dd className="text-micro text-ink-3">{selected.boundarySource}</dd>
            </div>
          </dl>
        ) : (
          <EmptyState title="Pick a district on the map" compact>
            Keyboard users: the district list and search are added with the place check in the map stage.
          </EmptyState>
        )}
      </Panel>
    </div>
  );
}
