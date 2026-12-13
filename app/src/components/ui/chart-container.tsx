"use client";

import type { ReactNode } from "react";
import { Skeleton } from "./skeleton";
import { EmptyState, ErrorState } from "./states";

export type LoadState = "loading" | "empty" | "error" | "ready";

export interface ChartContainerProps {
  state: LoadState;
  /** Fixed plot height keeps the layout steady across states */
  height?: number;
  emptyTitle?: string;
  emptyBody?: ReactNode;
  errorTitle?: string;
  errorBody?: ReactNode;
  onRetry?: () => void;
  /** Plain-language summary for screen readers: what the chart shows */
  summary?: string;
  children?: ReactNode;
}

/** Chart container: one place that handles size and the loading, empty and error states. */
export function ChartContainer({
  state,
  height = 260,
  emptyTitle = "No data for this selection",
  emptyBody,
  errorTitle = "The chart data did not load",
  errorBody,
  onRetry,
  summary,
  children,
}: ChartContainerProps) {
  return (
    <div className="relative w-full min-w-0" style={{ minHeight: height }}>
      {state === "loading" && (
        <div role="status" aria-label="Loading chart" className="flex h-full flex-col justify-end gap-2" style={{ height }}>
          <Skeleton className="h-full w-full" />
        </div>
      )}
      {state === "empty" && (
        <div className="flex items-center" style={{ minHeight: height }}>
          <EmptyState title={emptyTitle} className="w-full">
            {emptyBody}
          </EmptyState>
        </div>
      )}
      {state === "error" && (
        <div className="flex items-center" style={{ minHeight: height }}>
          <ErrorState title={errorTitle} onRetry={onRetry} className="w-full">
            {errorBody}
          </ErrorState>
        </div>
      )}
      {state === "ready" && (
        <figure className="m-0" style={{ height }}>
          {summary && <figcaption className="sr-only">{summary}</figcaption>}
          {children}
        </figure>
      )}
    </div>
  );
}
