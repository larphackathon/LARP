import { CheckCircle2, ExternalLink, Loader2, XCircle } from "lucide-react";
import type { ToolActivity } from "@/ai/messages";
import type { SourceRef } from "@/ai/types";

/** Parts of an assistant answer shared by the assistant page and Saathi's panel. */

const dateFmt = new Intl.DateTimeFormat(undefined, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

export function ToolLine({ t }: { t: ToolActivity }) {
  return (
    <li className="flex items-start gap-2 text-small">
      {t.status === "running" ? (
        <Loader2 className="mt-0.5 h-4 w-4 shrink-0 animate-spin text-ink-3" aria-hidden />
      ) : t.status === "done" ? (
        <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-positive" aria-hidden />
      ) : (
        <XCircle className="mt-0.5 h-4 w-4 shrink-0 text-danger" aria-hidden />
      )}
      <span className="min-w-0">
        <span className="text-ink">{t.activity}</span>
        <span className="sr-only">{t.status === "running" ? " (running)" : t.status === "done" ? " (done)" : " (failed)"}</span>
        <span className="ml-1.5 font-mono text-micro text-ink-3">{t.name}</span>
        {t.summary && <span className="block text-micro text-ink-3">{t.status === "error" ? "Failed: " : ""}{t.summary}{t.ms !== undefined ? ` · ${(t.ms / 1000).toFixed(1)} s` : ""}</span>}
      </span>
    </li>
  );
}

export function SourceList({ sources }: { sources: SourceRef[] }) {
  if (!sources.length) return null;
  return (
    <div className="mt-3 border-t border-line pt-2.5">
      <h4 className="mb-1.5 text-micro font-semibold uppercase tracking-wide text-ink-3">Data used ({sources.length})</h4>
      <ol className="space-y-1.5">
        {sources.map((s, i) => (
          <li key={`${s.sourceId}-${s.dataset}-${i}`} className="text-small">
            <a href={s.url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 font-medium text-accent hover:text-accent-strong">
              {s.name}
              <ExternalLink className="h-3 w-3" aria-hidden />
            </a>
            {s.dataset && <span className="ml-1.5 font-mono text-micro text-ink-3">{s.dataset}</span>}
            <span className="block text-micro text-ink-3">
              {[s.kind && `Kind: ${s.kind}`, s.period?.from && `Period: ${s.period.from.slice(0, 10)}${s.period.to && s.period.to !== s.period.from ? ` to ${s.period.to.slice(0, 10)}` : ""}`, s.coverage && `Coverage: ${s.coverage}`, s.retrievedAt && `Retrieved ${dateFmt.format(new Date(s.retrievedAt))}`, s.licence]
                .filter(Boolean)
                .join(" · ")}
            </span>
          </li>
        ))}
      </ol>
    </div>
  );
}
