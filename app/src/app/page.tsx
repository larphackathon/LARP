import type { Metadata } from "next";
import { findNavItem } from "@/config/navigation";
import { PageContainer, PageHeader } from "@/components/ui/page";
import { Welcome } from "@/components/sachet/welcome";
import { SachetDashboard } from "./sachet-dashboard";

const page = findNavItem("/");
export const metadata: Metadata = { title: page.label };

export default function DashboardPage() {
  return (
    <PageContainer>
      <PageHeader item={page} />
      <Welcome />
      <SachetDashboard />
    </PageContainer>
  );
}
