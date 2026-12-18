import type { Metadata } from "next";
import { Suspense } from "react";
import { preloadModule } from "react-dom";
import { findNavItem } from "@/config/navigation";
import { PageContainer, PageHeader } from "@/components/ui/page";
import { Skeleton } from "@/components/ui/skeleton";
import { MAPLIBRE_URL } from "@/lib/maplibre";
import { HazardMap } from "./hazard-map";

const page = findNavItem("/map");
export const metadata: Metadata = { title: page.label };

export default function MapPage() {
  // MapLibre (300 KB compressed) is the map's critical path: start it from the HTML instead of after the
  // page's code has run. Measured on a throttled phone (docs/sachet/MAP_PERFORMANCE_OPTIMIZATION.md).
  // The map's data requests are not preloaded: they are small and, measured, preloading them delayed both
  // the first paint and the map on a slow connection by competing with the page's code.
  preloadModule(MAPLIBRE_URL, { as: "script" });
  return (
    <PageContainer>
      {/* The basemap host: open its connection while MapLibre loads (style, tiles and fonts come from it). */}
      <link rel="preconnect" href="https://tiles.openfreemap.org" crossOrigin="anonymous" />
      <PageHeader item={page} />
      <Suspense fallback={<Skeleton className="h-[60vh] w-full" />}>
        <HazardMap />
      </Suspense>
    </PageContainer>
  );
}
