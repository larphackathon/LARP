import type { ReactNode } from "react";
import type { LucideIcon } from "lucide-react";
import { Inbox, TriangleAlert, RefreshCw } from "lucide-react";
import { cn } from "@/lib/cn";
import { Button } from "./button";

interface StateProps {
  title: string;
  children?: ReactNode;
  action?: ReactNode;
  icon?: LucideIcon;
  className?: string;
  /** compact fits inside a chart or metric slot */
  compact?: boolean;
}

/** Empty state: says why there is nothing here and what the person can do next. */
export function EmptyState({ title, children, action, icon: Icon = Inbox, className, compact }: StateProps) {
  return (
    <div
      className={cn(
        "flex flex-col items-start gap-2 rounded-control border border-dashed border-line-strong bg-surface-2/60",
        compact ? "p-3" : "p-5",
        className,
      )}
    >
      <Icon className="size-4.5 text-ink-3" aria-hidden="true" strokeWidth={1.75} />
      <p className="text-body font-medium text-ink">{title}</p>
      {children && <div className="max-w-[62ch] text-small text-ink-2">{children}</div>}
      {action && <div className="mt-1">{action}</div>}
    </div>
  );
}

/** Error state: what failed and what to do next. No apology, no stack trace. */
export function ErrorState({
  title,
  children,
  onRetry,
  retryLabel = "Try again",
  className,
  compact,
}: StateProps & { onRetry?: () => void; retryLabel?: string }) {
  return (
    <div
      role="alert"
      className={cn(
        "flex flex-col items-start gap-2 rounded-control border border-danger/35 bg-danger-soft",
        compact ? "p-3" : "p-5",
        className,
      )}
    >
      <TriangleAlert className="size-4.5 text-danger" aria-hidden="true" strokeWidth={1.75} />
      <p className="text-body font-medium text-ink">{title}</p>
      {children && <div className="max-w-[62ch] text-small text-ink-2">{children}</div>}
      {onRetry && (
        <Button size="sm" variant="secondary" onClick={onRetry} className="mt-1">
          <RefreshCw className="size-3.5" aria-hidden="true" />
          {retryLabel}
        </Button>
      )}
    </div>
  );
}
