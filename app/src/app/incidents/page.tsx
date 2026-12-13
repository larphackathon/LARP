import type { Metadata } from "next";
import { Suspense } from "react";
import { findNavItem } from "@/config/navigation";
import { PageContainer, PageHeader } from "@/components/ui/page";
import { PanelSkeleton } from "@/components/ui/skeleton";
import { IncidentList } from "./incident-list";
import { ReviewQueue } from "./review-queue";
import { IncidentTimeline } from "./timeline";

const page = findNavItem("/incidents");
export const metadata: Metadata = { title: page.label };

export default function IncidentsPage() {
  return (
    <PageContainer>
      <PageHeader item={page} />
      <div className="flex flex-col gap-5">
        <ReviewQueue />
        <Suspense fallback={<PanelSkeleton lines={5} />}>
          <IncidentTimeline />
        </Suspense>
        <IncidentList />
      </div>
    </PageContainer>
  );
}
