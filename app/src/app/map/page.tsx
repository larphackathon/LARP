import type { Metadata } from "next";
import { findNavItem } from "@/config/navigation";
import { PageContainer, PageHeader, PhaseNote } from "@/components/ui/page";
import { HazardMap } from "./hazard-map";

const page = findNavItem("/map");
export const metadata: Metadata = { title: page.label };

export default function MapPage() {
  return (
    <PageContainer>
      <PageHeader item={page}>
        <div className="mt-2">
          <PhaseNote phase={4}>Hazard layers, place checks and route checks are added in the map stage. Today the map shows the areas Sachet can assess.</PhaseNote>
        </div>
      </PageHeader>
      <HazardMap />
    </PageContainer>
  );
}
