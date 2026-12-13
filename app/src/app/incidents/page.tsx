import type { Metadata } from "next";
import { findNavItem } from "@/config/navigation";
import { PageContainer, PageHeader } from "@/components/ui/page";
import { IncidentList } from "./incident-list";
import { ReviewQueue } from "./review-queue";

const page = findNavItem("/incidents");
export const metadata: Metadata = { title: page.label };

export default function IncidentsPage() {
  return (
    <PageContainer>
      <PageHeader item={page} />
      <div className="flex flex-col gap-5">
        <ReviewQueue />
        <IncidentList />
      </div>
    </PageContainer>
  );
}
