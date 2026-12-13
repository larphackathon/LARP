import { CircleAlert, TriangleAlert } from "lucide-react";
import type { ValidationIssue } from "@/lib/sachet-types";
import { cn } from "@/lib/cn";

/** Validation results as words and icons (blocking vs. needs review), never colour alone. */
export function IssueList({ issues, note, className }: { issues: ValidationIssue[] | { code?: string; message: string; severity?: string }[]; note?: string; className?: string }) {
  if (!issues.length) return note ? <p className={cn("text-small text-ink-3", className)}>No automated problems found. {note}</p> : null;
  return (
    <div className={className}>
      <ul className="flex flex-col gap-1.5">
        {issues.map((i, k) => {
          const block = i.severity !== "warn";
          const Icon = block ? CircleAlert : TriangleAlert;
          return (
            <li key={`${i.code ?? "issue"}-${k}`} className="flex items-start gap-2 text-small text-ink-2">
              <Icon className={cn("mt-0.5 size-4 shrink-0", block ? "text-danger" : "text-warning")} aria-hidden="true" />
              <span>
                <span className={cn("font-mono text-micro font-medium", block ? "text-danger" : "text-warning")}>{block ? "Blocks" : "Review"}</span> {i.message}
              </span>
            </li>
          );
        })}
      </ul>
      {note && <p className="mt-2 text-micro text-ink-3">{note}</p>}
    </div>
  );
}
