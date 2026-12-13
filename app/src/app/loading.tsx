import { PageContainer } from "@/components/ui/page";
import { PanelSkeleton, Skeleton } from "@/components/ui/skeleton";

export default function Loading() {
  return (
    <PageContainer>
      <Skeleton className="mb-2 h-7 w-64" />
      <Skeleton className="mb-6 h-4 w-96 max-w-full" />
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
        <PanelSkeleton className="lg:col-span-2" lines={5} />
        <PanelSkeleton lines={5} />
      </div>
    </PageContainer>
  );
}
