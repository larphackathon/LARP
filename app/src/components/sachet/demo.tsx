import { FlaskConical, Megaphone } from "lucide-react";
import { ALERT_DEMO_NOTICE, DEMO_MODE_NOTICE, DEMO_RECORD_LABEL } from "@/core/sachet";
import { cn } from "@/lib/cn";

/**
 * DEMO marking. Uses the amber "not real" treatment shared with sample data (design-system.md):
 * anything fictional looks the same everywhere, with the words written out.
 */
export function DemoBadge({ className, label = "DEMO" }: { className?: string; label?: string }) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 whitespace-nowrap rounded-badge border border-warning/40 bg-warning-soft px-1.5 py-0.5 font-mono text-micro font-medium text-warning",
        className,
      )}
      title={DEMO_RECORD_LABEL}
    >
      <FlaskConical className="size-3" aria-hidden="true" />
      {label}
    </span>
  );
}

/** Full-width line for any list or card holding fictional records. */
export function DemoNote({ children, className }: { children?: React.ReactNode; className?: string }) {
  return (
    <p className={cn("sample-hatch rounded-control border border-warning/35 px-3 py-2 text-small text-ink-2", className)}>
      <span className="font-mono text-micro font-medium text-warning">{DEMO_RECORD_LABEL}</span>
      {children && <span className="mt-0.5 block">{children}</span>}
    </p>
  );
}

/** Required on every alert surface (ARCHITECTURE §8). */
export function AlertDemoNotice({ className }: { className?: string }) {
  return (
    <div role="note" className={cn("sample-hatch flex items-start gap-2 rounded-control border border-warning/45 px-3 py-2", className)}>
      <Megaphone className="mt-0.5 size-4 shrink-0 text-warning" aria-hidden="true" />
      <p className="text-small font-medium text-ink">{ALERT_DEMO_NOTICE}</p>
    </div>
  );
}

/** Prompt 5: persistent indicator on every alert creation, review, approval, delivery and history surface. */
export function DemoModeBanner({ className }: { className?: string }) {
  return (
    <div role="note" className={cn("sample-hatch flex items-start gap-2 rounded-control border-2 border-warning/60 px-3 py-2", className)}>
      <FlaskConical className="mt-0.5 size-4 shrink-0 text-warning" aria-hidden="true" />
      <p className="text-small font-semibold text-ink">
        {DEMO_MODE_NOTICE} <span className="font-normal text-ink-2">{ALERT_DEMO_NOTICE}</span>
      </p>
    </div>
  );
}
