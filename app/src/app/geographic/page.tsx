import type { Metadata } from "next";
import { Suspense } from "react";
import { findNavItem } from "@/config/navigation";
import { PageContainer, PageHeader } from "@/components/ui/page";
import { Skeleton } from "@/components/ui/skeleton";
import { GeoWorkspace } from "./geo-workspace";

const page = findNavItem("/geographic");
export const metadata: Metadata = { title: page.label };

export default function GeographicPage() {
  return (
    <PageContainer>
      <PageHeader item={page} />
      <Suspense fallback={<Skeleton className="h-[60vh] w-full" />}>
        <GeoWorkspace />
      </Suspense>
    </PageContainer>
  );
}
