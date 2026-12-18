import type { ReactNode } from "react";
import { cn } from "@/lib/cn";
import { SampleBadge } from "./kind-badge";

export interface PanelProps {
  /** For charts, state the answer ("Rain doubles by Thursday"), not the chart type. */
  title: string;
  description?: ReactNode;
  /** Controls on the right of the header */
  actions?: ReactNode;
  /** Usually a <SourceAttribution />, rendered as the panel's evidence line */
  footer?: ReactNode;
  /** Marks the whole panel as sample data: hatch plus badge */
  sample?: boolean;
  className?: string;
  bodyClassName?: string;
  id?: string;
  children: ReactNode;
  headingLevel?: "h2" | "h3";
}

/** Data visualisation panel: the one container for every block of content in the workspace. */
export function Panel({
  title,
  description,
  actions,
  footer,
  sample,
  className,
  bodyClassName,
  id,
  children,
  headingLevel = "h2",
}: PanelProps) {
  const Heading = headingLevel;
  const headingId = id ? `${id}-title` : undefined;
  return (
    <section
      id={id}
      aria-labelledby={headingId}
      className={cn("flex min-w-0 flex-col rounded-panel border border-line bg-surface shadow-card", className)}
    >
      <header className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2 px-4 pt-4 pb-3 sm:px-6 sm:pt-6 sm:pb-4">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <Heading id={headingId} className="text-h3 font-semibold tracking-[-0.01em] text-ink">
              {title}
            </Heading>
            {sample && <SampleBadge />}
          </div>
          {description && <p className="mt-1 max-w-[70ch] text-small text-ink-3">{description}</p>}
        </div>
        {actions && <div className="flex shrink-0 flex-wrap items-center gap-2">{actions}</div>}
      </header>
      <div className={cn("min-w-0 flex-1 px-4 pb-4 sm:px-6 sm:pb-6", sample && "sample-hatch", bodyClassName)}>{children}</div>
      {footer && <footer className="border-t border-line px-4 py-3 sm:px-6">{footer}</footer>}
    </section>
  );
}
