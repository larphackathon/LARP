import type { Metadata } from "next";
import { findNavItem } from "@/config/navigation";
import { PageContainer, PageHeader } from "@/components/ui/page";
import { ReportForm } from "./report-form";

const page = findNavItem("/report");
export const metadata: Metadata = { title: page.label };

export default function ReportPage() {
  return (
    <PageContainer>
      <PageHeader item={page} />
      <ReportForm />
    </PageContainer>
  );
}
