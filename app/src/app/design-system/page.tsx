import type { Metadata } from "next";
import { findNavItem } from "@/config/navigation";
import { PageContainer, PageHeader } from "@/components/ui/page";
import { Gallery } from "./gallery";

const page = findNavItem("/design-system");
export const metadata: Metadata = { title: page.label };

export default function DesignSystemPage() {
  return (
    <PageContainer>
      <PageHeader item={page} />
      <Gallery />
    </PageContainer>
  );
}
