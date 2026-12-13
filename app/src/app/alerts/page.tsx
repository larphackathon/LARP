import type { Metadata } from "next";
import { findNavItem } from "@/config/navigation";
import { PageContainer, PageHeader, PhaseNote } from "@/components/ui/page";
import { AlertDemoNotice } from "@/components/sachet/demo";
import { AlertList } from "./alert-list";

const page = findNavItem("/alerts");
export const metadata: Metadata = { title: page.label };

export default function AlertsPage() {
  return (
    <PageContainer>
      <PageHeader item={page}>
        <div className="mt-2">
          <PhaseNote phase={5}>Drafting, approval, simulated delivery, expiry and all-clear arrive in the governance stage. This page lists stored demo alerts only.</PhaseNote>
        </div>
      </PageHeader>
      <AlertDemoNotice className="mb-5" />
      <AlertList />
    </PageContainer>
  );
}
