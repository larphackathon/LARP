import type { Metadata } from "next";
import { Suspense } from "react";
import { findNavItem } from "@/config/navigation";
import { PageContainer, PageHeader } from "@/components/ui/page";
import { PanelSkeleton } from "@/components/ui/skeleton";
import { IndicatorExplorer } from "./indicator-explorer";

const page = findNavItem("/explorer");
export const metadata: Metadata = { title: page.label };

export default function ExplorerPage() {
  return (
    <PageContainer>
      <PageHeader item={page} />
      <Suspense fallback={<PanelSkeleton lines={6} />}>
        <IndicatorExplorer />
      </Suspense>
    </PageContainer>
  );
}
