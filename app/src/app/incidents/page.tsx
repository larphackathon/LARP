import type { Metadata } from "next";
import { findNavItem } from "@/config/navigation";
import { PageContainer, PageHeader } from "@/components/ui/page";
import { IncidentList } from "./incident-list";

const page = findNavItem("/incidents");
export const metadata: Metadata = { title: page.label };

export default function IncidentsPage() {
  return (
    <PageContainer>
      <PageHeader item={page} />
      <IncidentList />
    </PageContainer>
  );
}
