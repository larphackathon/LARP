"use client";

import { Lightbulb } from "lucide-react";
import { KindBadge } from "@/components/ui/kind-badge";
import { Panel } from "@/components/ui/panel";
import { Skeleton } from "@/components/ui/skeleton";
import { EmptyState, ErrorState } from "@/components/ui/states";
import { useWorkspace } from "@/components/workspace/workspace-context";
import { useApi } from "@/lib/use-api";
import { AskAssistantButton } from "@/components/ui/ask-assistant";
import type { Insight, InsightsResponse, RuleRun } from "@/lib/api-types";
import { formatTime, formatValue } from "@/lib/format";

const OUTCOME: Record<RuleRun["outcome"], string> = {
  flagged: "Flagged",
  nothing_unusual: "Nothing unusual",
  not_run: "Not run",
};

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className="text-micro font-medium text-ink-3">{label}</dt>
      <dd className="text-small text-ink-2">{children}</dd>
    </div>
  );
}

/** One insight with every field the brief asks for: what, where, when, measurement, baseline, source, why and limits. */
function InsightCard({ insight: i }: { insight: Insight }) {
  return (
    <article className="rounded-panel border border-line bg-surface p-4" aria-labelledby={`${i.id}-t`}>
      <div className="flex flex-wrap items-center gap-2">
        <span className="rounded-badge border border-line-strong px-1.5 py-0.5 font-mono text-micro text-ink-2">Statistical detection</span>
        <KindBadge kind={i.measurement.kind} compact />
        <span className="font-mono text-micro text-ink-3">
          {i.direction === "higher" ? "▲ higher than comparison" : "▼ lower than comparison"}
        </span>
      </div>
      <h3 id={`${i.id}-t`} className="mt-2 text-h3 font-semibold text-ink">
        {i.title}
      </h3>
      <p className="mt-1 text-body text-ink-2">{i.what}</p>
      <dl className="mt-3 grid gap-3 sm:grid-cols-2">
        <Field label="Where">
          {i.where.name}
          {i.where.lat != null && i.where.lon != null && (
            <span className="font-mono text-micro text-ink-3">
              {" "}
              ({i.where.lat.toFixed(2)}, {i.where.lon.toFixed(2)})
            </span>
          )}
        </Field>
        <Field label="When">{i.period.label}</Field>
        <Field label="Measurement">
          {i.measurement.name}: <span className="tabular font-mono text-ink">{formatValue(i.measurement.value)}</span> {i.measurement.unitLabel}
        </Field>
        <Field label="Compared with">{i.comparison}</Field>
        <Field label="Why it was flagged">{i.why}</Field>
        <Field label="Rule">
          {i.rule.name} <span className="font-mono text-micro text-ink-3">({i.rule.id} v{i.rule.version})</span>
          <span className="block text-micro text-ink-3">{i.rule.description}</span>
        </Field>
      </dl>
      <div className="mt-3">
        <p className="text-micro font-medium text-ink-3">Limitations</p>
        <ul className="list-disc space-y-0.5 pl-5 text-small text-ink-2">
          {i.limitations.map((l) => (
            <li key={l}>{l}</li>
          ))}
        </ul>
      </div>
      <p className="mt-3 font-mono text-micro text-ink-3">
        <span className="text-ink-2">Source</span>{" "}
        <a href={i.source.url} target="_blank" rel="noreferrer" className="underline decoration-line-strong underline-offset-2 hover:text-accent">
          {i.source.attribution}
        </a>{" "}
        · dataset {i.source.datasetId} · {i.recordIds.length} record{i.recordIds.length === 1 ? "" : "s"} behind it
      </p>
      <AskAssistantButton
        className="mt-3"
        label="Explain this insight"
        question="Explain this climate insight: what the numbers show, how unusual it is, and what it does not show."
        context={() => ({ type: "insight", page: "/insights", title: i.title, data: { ...i, recordIds: i.recordIds.slice(0, 8) } })}
      />
    </article>
  );
}

/** Runs every insight rule on the server and lists what fired, plus every rule's outcome. */
export function InsightsFeed() {
  const { filters, location } = useWorkspace();
  const params = new URLSearchParams({ countries: filters.countries.join(",") || "OWID_WRL" });
  if (location) {
    params.set("lat", String(location.lat));
    params.set("lon", String(location.lon));
    params.set("place", location.name.slice(0, 120));
  }
  const { status, data, error, retry } = useApi<InsightsResponse>(`/api/insights?${params}`);

  return (
    <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
      <section aria-labelledby="flagged" className="space-y-3 xl:col-span-7">
        <h2 id="flagged" className="text-h2 font-semibold">
          What the rules flagged
        </h2>
        {status === "error" ? (
          <ErrorState title="Insights did not load" onRetry={retry}>
            {error}
          </ErrorState>
        ) : status !== "ready" ? (
          <>
            <Skeleton className="h-40" />
            <Skeleton className="h-40" />
          </>
        ) : data.insights.length === 0 && !data.runs.some((r) => r.outcome === "nothing_unusual") ? (
          <EmptyState title="No rule could run" icon={Lightbulb}>
            The sources these rules read did not answer, so nothing was evaluated. That is not the same as nothing unusual. The table beside this gives the reason for each rule.
          </EmptyState>
        ) : data.insights.length === 0 ? (
          <EmptyState title="Nothing unusual right now" icon={Lightbulb}>
            Every rule that could run found the latest values inside their usual range. The table beside this lists each rule and its result.
          </EmptyState>
        ) : (
          data.insights.map((i) => <InsightCard key={i.id} insight={i} />)
        )}
      </section>
      <Panel
        id="rules"
        title="Rules evaluated"
        description="Every rule, every target, and its outcome. A rule that could not run says why. The same data always gives the same result."
        className="xl:col-span-5"
        footer={status === "ready" ? <p className="font-mono text-micro text-ink-3">Evaluated {formatTime(data.generatedAt)}</p> : undefined}
      >
        {status === "ready" ? (
          <ul className="-mx-4 divide-y divide-line border-y border-line">
            {data.runs.map((r, n) => (
              <li key={`${r.ruleId}-${r.target}-${n}`} className="px-4 py-2.5">
                <div className="flex items-baseline justify-between gap-3">
                  <span className="text-small font-medium text-ink">{r.target}</span>
                  <span className="shrink-0 font-mono text-micro text-ink-2">
                    {r.outcome === "flagged" ? "● " : r.outcome === "not_run" ? "○ " : "– "}
                    {OUTCOME[r.outcome]}
                  </span>
                </div>
                <p className="text-micro text-ink-3">
                  {r.name} <span className="font-mono">({r.ruleId} v{r.version})</span>
                </p>
                <p className="text-small text-ink-2">{r.detail}</p>
              </li>
            ))}
          </ul>
        ) : (
          <Skeleton className="h-64" />
        )}
      </Panel>
    </div>
  );
}
