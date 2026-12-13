import type { Metadata } from "next";
import { findNavItem } from "@/config/navigation";
import { PageContainer, PageHeader } from "@/components/ui/page";
import { AssistantWorkspace } from "./assistant-workspace";

const page = findNavItem("/assistant");
export const metadata: Metadata = { title: page.label };

export default function AssistantPage() {
  return (
    <PageContainer>
      <PageHeader item={page} />
      <AssistantWorkspace />
    </PageContainer>
  );
}
