import type { Metadata } from "next";
import { Suspense } from "react";
import { findNavItem } from "@/config/navigation";
import { PageContainer, PageHeader } from "@/components/ui/page";
import { Skeleton } from "@/components/ui/skeleton";
import { FieldSafety } from "./field-safety";

const page = findNavItem("/field");
export const metadata: Metadata = { title: page.label };

export default function FieldPage() {
  return (
    <PageContainer className="max-w-3xl">
      <PageHeader item={page} />
      <Suspense fallback={<Skeleton className="h-64 w-full" />}>
        <FieldSafety />
      </Suspense>
    </PageContainer>
  );
}
