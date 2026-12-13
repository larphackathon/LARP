import type { Metadata } from "next";
import { findNavItem } from "@/config/navigation";
import { PageContainer, PageHeader } from "@/components/ui/page";
import { OpsHealth } from "./ops-health";

const page = findNavItem("/ops");
export const metadata: Metadata = { title: page.label };

export default function OpsPage() {
  return (
    <PageContainer>
      <PageHeader item={page} />
      <OpsHealth />
    </PageContainer>
  );
}
