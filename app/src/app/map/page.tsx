import type { Metadata } from "next";
import { Suspense } from "react";
import { findNavItem } from "@/config/navigation";
import { PageContainer, PageHeader } from "@/components/ui/page";
import { Skeleton } from "@/components/ui/skeleton";
import { HazardMap } from "./hazard-map";

const page = findNavItem("/map");
export const metadata: Metadata = { title: page.label };

export default function MapPage() {
  return (
    <PageContainer>
      <PageHeader item={page} />
      <Suspense fallback={<Skeleton className="h-[60vh] w-full" />}>
        <HazardMap />
      </Suspense>
    </PageContainer>
  );
}
