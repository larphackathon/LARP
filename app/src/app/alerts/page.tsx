import type { Metadata } from "next";
import { findNavItem } from "@/config/navigation";
import { PageContainer, PageHeader } from "@/components/ui/page";
import { DemoModeBanner } from "@/components/sachet/demo";
import { AlertCentre } from "./alert-centre";

const page = findNavItem("/alerts");
export const metadata: Metadata = { title: page.label };

export default function AlertsPage() {
  return (
    <PageContainer>
      <PageHeader item={page} />
      <DemoModeBanner className="mb-5" />
      <AlertCentre />
    </PageContainer>
  );
}
