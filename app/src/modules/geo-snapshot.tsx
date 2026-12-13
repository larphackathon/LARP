"use client";

import Link from "next/link";
import { useWorkspace } from "@/components/workspace/workspace-context";
import { GeoSummary } from "@/components/ui/geo-panel";
import { Panel } from "@/components/ui/panel";
import { SourceAttribution } from "@/components/ui/source-attribution";

/** Dashboard slot for geographic intelligence: the selected place and a route to the map page. */
export function GeoSnapshot() {
  const { location } = useWorkspace();
  return (
    <Panel
      id="geo"
      title={location ? `Looking at ${location.name}` : "No place selected yet"}
      description="Map layers and nearby stations arrive in Phase 3."
      footer={<SourceAttribution note="your input (coordinates typed by you)" />}
    >
      <GeoSummary location={location} />
      <Link href="/geographic" className="mt-4 inline-block text-small font-medium text-accent hover:underline">
        Open geographic intelligence
      </Link>
    </Panel>
  );
}
