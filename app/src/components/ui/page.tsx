import type { ReactNode } from "react";
import type { NavItem } from "@/config/navigation";
import { cn } from "@/lib/cn";

/** Page container: one max width and gutter for every route. */
export function PageContainer({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cn("mx-auto w-full max-w-[80rem] px-4 py-6 sm:px-6 lg:px-10 lg:py-10", className)}>{children}</div>;
}

/** Page heading read from the navigation registry so titles never drift from the menu. */
export function PageHeader({ item, actions, children }: { item: NavItem; actions?: ReactNode; children?: ReactNode }) {
  return (
    <div className="relative mb-8 flex flex-wrap items-end justify-between gap-x-6 gap-y-3 border-b border-line pb-6 after:absolute after:-bottom-px after:left-0 after:h-0.5 after:w-12 after:rounded-full after:bg-accent">
      <div className="min-w-0">
        <h1 className="text-h1 font-semibold tracking-[-0.025em] text-ink">{item.label}</h1>
        <p className="mt-2 max-w-[68ch] text-body text-ink-2">{item.description}</p>
        {children}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

/** States which roadmap phase completes a module. Plain text, not a decorative control. */
export function PhaseNote({ phase, children }: { phase: number; children: ReactNode }) {
  return (
    <p className="flex flex-wrap items-baseline gap-x-2 text-small text-ink-3">
      <span className="font-mono text-micro text-ink-2">Phase {phase}</span>
      <span>{children}</span>
    </p>
  );
}
