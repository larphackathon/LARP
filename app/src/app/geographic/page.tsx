import type { Metadata } from "next";
import { Layers } from "lucide-react";
import { findNavItem } from "@/config/navigation";
import { PageContainer, PageHeader } from "@/components/ui/page";
import { Panel } from "@/components/ui/panel";
import { KindBadge } from "@/components/ui/kind-badge";
import { SourceAttribution } from "@/components/ui/source-attribution";
import { EmptyState } from "@/components/ui/states";
import { PlacePanel } from "./place-panel";

const page = findNavItem("/geographic");
export const metadata: Metadata = { title: page.label };

const PLANNED_LAYERS = [
  { name: "Air-quality stations", source: "openaq", kind: "observed" as const, note: "Points; distance to nearest station shown" },
  { name: "Active fire detections", source: "nasa-firms", kind: "observed" as const, note: "Points; a heat signal, not a confirmed fire" },
  { name: "Model grid values", source: "open-meteo", kind: "modelled" as const, note: "Grid cell around the selected place" },
];

export default function GeographicPage() {
  return (
    <PageContainer>
      <PageHeader item={page} />
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        <div className="lg:col-span-4">
          <PlacePanel />
        </div>
        <Panel
          id="map"
          title="Map"
          description="Map library not chosen yet (MapLibre or Leaflet is an open decision)."
          className="lg:col-span-8"
          footer={<SourceAttribution note="no map tiles loaded" />}
        >
          <EmptyState title="The map is not built yet" icon={Layers} className="min-h-64 justify-center">
            Phase 3 adds the map, click-to-select a place, and the layers listed below. Each layer will carry its own
            legend and source line. The place you set on the left is already shared with every page.
          </EmptyState>
        </Panel>
        <Panel id="layers" title="Planned map layers" description="Each layer shows its data kind and source." className="lg:col-span-12">
          <ul className="-mx-4 divide-y divide-line border-y border-line">
            {PLANNED_LAYERS.map((l) => (
              <li key={l.name} className="flex flex-col gap-1.5 px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
                <span>
                  <span className="block font-medium text-ink">{l.name}</span>
                  <span className="block text-small text-ink-3">{l.note}</span>
                </span>
                <span className="flex items-center gap-3">
                  <KindBadge kind={l.kind} />
                  <SourceAttribution sources={[l.source]} className="[&>span:not(:first-child)]:hidden" />
                </span>
              </li>
            ))}
          </ul>
        </Panel>
      </div>
    </PageContainer>
  );
}
