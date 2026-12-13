import { CircleCheck, CircleDashed, CircleHelp, CircleSlash, Clock, ShieldCheck, ShieldQuestion, ShieldX, Copy } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { VERIFICATION_LABEL } from "@/core/sachet";
import { cn } from "@/lib/cn";

export type FeedState = "healthy" | "degraded" | "stale" | "unavailable" | "unknown";

const FEED: Record<FeedState, { label: string; icon: LucideIcon; tone: string }> = {
  healthy: { label: "Healthy", icon: CircleCheck, tone: "text-positive" },
  degraded: { label: "Degraded", icon: CircleDashed, tone: "text-warning" },
  stale: { label: "Stale", icon: Clock, tone: "text-warning" },
  unavailable: { label: "Unavailable", icon: CircleSlash, tone: "text-danger" },
  unknown: { label: "Not checked yet", icon: CircleHelp, tone: "text-ink-3" },
};

/** Feed or service state as icon plus words. A healthy feed never means "no hazard". */
export function StatusIndicator({ state, className, title }: { state: FeedState; className?: string; title?: string }) {
  const f = FEED[state];
  const Icon = f.icon;
  return (
    <span className={cn("inline-flex items-center gap-1.5 whitespace-nowrap text-small text-ink-2", className)} title={title}>
      <Icon className={cn("size-3.5", f.tone)} aria-hidden="true" />
      {f.label}
    </span>
  );
}

const VER: Record<string, { icon: LucideIcon; tone: string }> = {
  unverified: { icon: ShieldQuestion, tone: "text-warning" },
  under_review: { icon: ShieldQuestion, tone: "text-ink-3" },
  verified: { icon: ShieldCheck, tone: "text-positive" },
  rejected: { icon: ShieldX, tone: "text-danger" },
  duplicate: { icon: Copy, tone: "text-ink-3" },
};

/** Verification status. Unverified reports are always labelled as such in words. */
export function VerificationBadge({ status, className }: { status: string; className?: string }) {
  const v = VER[status] ?? VER.unverified;
  const Icon = v.icon;
  return (
    <span className={cn("inline-flex items-center gap-1 whitespace-nowrap rounded-badge border border-line bg-surface-2 px-1.5 py-0.5 text-micro font-medium text-ink", className)}>
      <Icon className={cn("size-3.5", v.tone)} aria-hidden="true" />
      {VERIFICATION_LABEL[status] ?? status}
    </span>
  );
}
