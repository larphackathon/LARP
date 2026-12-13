import { cn } from "@/lib/cn";

/** Loading placeholder. Pass the final element's size so the layout does not jump. */
export function Skeleton({ className }: { className?: string }) {
  return <div aria-hidden="true" className={cn("skeleton-pulse rounded-control bg-surface-2", className)} />;
}

export function PanelSkeleton({ lines = 3, className }: { lines?: number; className?: string }) {
  return (
    <div role="status" aria-label="Loading" className={cn("rounded-panel border border-line bg-surface p-4", className)}>
      <Skeleton className="h-4 w-1/3" />
      <div className="mt-4 space-y-2.5">
        {Array.from({ length: lines }, (_, i) => (
          <Skeleton key={i} className={cn("h-3", i % 2 ? "w-4/5" : "w-full")} />
        ))}
      </div>
    </div>
  );
}
