"use client";

import { useWorkspace } from "@/components/workspace/workspace-context";
import { GeoSummary, LocationForm, PlaceSearch } from "@/components/ui/geo-panel";
import { Panel } from "@/components/ui/panel";

export function PlacePanel() {
  const { location } = useWorkspace();
  return (
    <Panel id="place" title={location ? location.name : "Choose a place"} description="Search by place name or type coordinates." bodyClassName="space-y-4">
      <GeoSummary location={location} />
      <div className="border-t border-line pt-4">
        <PlaceSearch />
      </div>
      <div className="border-t border-line pt-4">
        <LocationForm />
      </div>
    </Panel>
  );
}
