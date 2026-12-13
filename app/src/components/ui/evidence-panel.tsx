"use client";

import { ChevronRight, Download } from "lucide-react";
import { getIndicator } from "@/core/indicators";
import type { ProvenanceRecord } from "@/core/provenance";
import { getSource } from "@/core/sources";
import { DATA_KINDS } from "@/core/data-kinds";
import { downloadCsv } from "@/components/charts/chart-kit";
import { formatTime, formatValidTime, formatValue } from "@/lib/format";
import { METHODS, type MethodId } from "@/services/methods";

const RES_LABEL: Record<string, string> = {
  instant: "instantaneous (model time step)",
  PT15M: "15 minutes",
  PT1H: "hourly",
  P1D: "daily (UTC days)",
  P1M: "monthly",
  P3M: "seasonal (3 months)",
  P1Y: "annual",
  climatology: "climatology",
};

export interface EvidencePanelProps {
  records: ProvenanceRecord[];
  methods?: MethodId[];
  /** Extra notes for this view, such as a substitution or a compatibility note */
  notes?: string[];
  /** File name stem for the CSV download */
  fileStem?: string;
  /** Heading override */
  summaryLabel?: string;
}

/**
 * The expandable Source and Methodology panel under every analytical view: who supplied the data,
 * which dataset and request, the observation period, retrieval time, unit, processing,
 * resolution, limitations, the methods applied, and the observations themselves.
 */
export function EvidencePanel({ records, methods = [], notes = [], fileStem = "observations", summaryLabel = "Source and methodology" }: EvidencePanelProps) {
  if (!records.length) {
    return (
      <p className="font-mono text-micro text-ink-3">
        {summaryLabel}: no records were returned, so there is nothing to inspect.
      </p>
    );
  }
  const byDataset = new Map<string, ProvenanceRecord[]>();
  for (const r of records) {
    const k = `${r.source.providerId}|${r.source.datasetId}|${r.indicator.code}|${r.location.country ?? r.location.name ?? ""}`;
    byDataset.set(k, [...(byDataset.get(k) ?? []), r]);
  }
  const first = records[0];
  const def = getIndicator(first.indicator.code);
  const sorted = [...records].sort((a, b) => a.time.validFrom.localeCompare(b.time.validFrom));
  const from = sorted[0].time.validFrom;
  const last = sorted.at(-1)!;
  const to = last.time.validTo ?? last.time.validFrom;
  const retrieved = records.map((r) => r.time.retrievedAt).sort().at(-1)!;
  const steps = [...new Set(records.flatMap((r) => r.processing.steps))];
  const limitations = [...new Set([...records.flatMap((r) => r.quality.limitations), ...[...byDataset.values()].flatMap((rs) => getSource(rs[0].source.providerId)?.limitations ?? [])])];
  const flagged = records.filter((r) => r.quality.flags.length).length;
  const warnings = records.filter((r) => r.quality.validation.some((v) => v.status !== "pass")).length;
  // Staleness is about whether the dataset is current: judge it on the newest record only.
  const stale = last.quality.stale;
  const kinds = [...new Set(records.map((r) => (r.value === null ? "unavailable" : r.kind)))];

  return (
    <details className="group rounded-control border border-line bg-surface-2/60 text-small">
      <summary className="flex cursor-pointer list-none items-center gap-1.5 px-3 py-2 text-micro font-medium text-accent">
        <ChevronRight className="size-3.5 transition-transform group-open:rotate-90" aria-hidden="true" />
        {summaryLabel}
        <span className="font-normal text-ink-3">
          · {records.length} record{records.length === 1 ? "" : "s"} · {[...byDataset.values()].map((rs) => getSource(rs[0].source.providerId)?.name ?? rs[0].source.providerId).filter((v, i, a) => a.indexOf(v) === i).join(", ")}
        </span>
      </summary>
      <div className="space-y-4 border-t border-line px-3 py-3">
        <p className="text-small text-ink-2">
          These values were obtained from the provider{byDataset.size > 1 ? "s" : ""} below. This application did not measure them; it fetched, checked
          {steps.some((s) => s.startsWith("converted")) ? ", converted units" : ""}
          {methods.length ? " and analysed" : ""} them.
        </p>
        <dl className="grid grid-cols-1 gap-x-6 gap-y-2 font-mono text-micro sm:grid-cols-2">
          {[...byDataset.values()].map((rs) => {
            const r = rs[0];
            const s = getSource(r.source.providerId);
            return (
              <div key={`${r.source.providerId}${r.source.datasetId}${r.location.country ?? r.location.name}`} className="sm:col-span-2">
                <dt className="text-ink-3">Provider and dataset</dt>
                <dd className="text-ink">
                  {s?.provider ?? r.source.providerId}: {s?.name} · dataset <span className="text-ink-2">{r.source.datasetId}</span>
                  {r.source.datasetVersion ? ` (${r.source.datasetVersion})` : ""}
                  {r.source.originalVariable ? ` · variable ${r.source.originalVariable}` : ""}
                  {r.location.name || r.location.country ? ` · ${r.location.name ?? r.location.country}` : ""}
                </dd>
                {r.source.upstream?.length ? <dd className="text-ink-3">Upstream: {r.source.upstream.map((u) => u.name).join("; ")}</dd> : null}
                <dd className="flex flex-wrap gap-x-3">
                  <a href={r.source.url} target="_blank" rel="noreferrer" className="break-all text-accent underline decoration-line-strong underline-offset-2">
                    Original request or dataset
                  </a>
                  {s && (
                    <a href={s.docsUrl} target="_blank" rel="noreferrer" className="text-accent underline decoration-line-strong underline-offset-2">
                      Provider documentation
                    </a>
                  )}
                  <span className="text-ink-3">
                    {r.source.attribution} · {r.source.licence}
                  </span>
                </dd>
              </div>
            );
          })}
          <div>
            <dt className="text-ink-3">Observation period</dt>
            <dd className="text-ink">
              {formatValidTime(sorted[0])} to {formatValidTime(last)} <span className="text-ink-3">({from.slice(0, 10)} to {to.slice(0, 10)}, UTC)</span>
            </dd>
          </div>
          <div>
            <dt className="text-ink-3">Retrieved by this server</dt>
            <dd className="text-ink">{formatTime(retrieved)}</dd>
          </div>
          <div>
            <dt className="text-ink-3">Unit</dt>
            <dd className="text-ink">
              {def?.unitLabel ?? first.unit} <span className="text-ink-3">(UCUM {first.unit})</span>
            </dd>
          </div>
          <div>
            <dt className="text-ink-3">Data kind</dt>
            <dd className="text-ink">{kinds.map((k) => DATA_KINDS[k].label).join(", ")}</dd>
          </div>
          <div>
            <dt className="text-ink-3">Geographic resolution</dt>
            <dd className="text-ink">
              {first.location.spatialResolution ?? first.location.scope}
              {first.location.lat !== null && first.location.lon !== null ? ` · cell centre ${first.location.lat.toFixed(3)}, ${first.location.lon.toFixed(3)}` : ""}
              {first.location.requested ? ` · requested ${first.location.requested.lat.toFixed(3)}, ${first.location.requested.lon.toFixed(3)}` : ""}
            </dd>
          </div>
          <div>
            <dt className="text-ink-3">Temporal resolution and update cycle</dt>
            <dd className="text-ink">
              {RES_LABEL[first.temporalResolution] ?? first.temporalResolution} · provider updates {getSource(first.source.providerId)?.updateFrequency ?? first.updateFrequency}
            </dd>
          </div>
          <div className="sm:col-span-2">
            <dt className="text-ink-3">Processing</dt>
            <dd className="text-ink">{steps.length ? steps.join("; ") : "Values as reported by the provider."}</dd>
          </div>
          <div className="sm:col-span-2">
            <dt className="text-ink-3">Quality</dt>
            <dd className="text-ink">
              {flagged} record{flagged === 1 ? "" : "s"} with provider flags · {warnings} with warnings from our checks · newest record {stale ? "stale (older than the source's usual update cycle allows)" : "current for the source's update cycle"}
            </dd>
          </div>
        </dl>
        {notes.length > 0 && (
          <ul className="list-disc space-y-1 pl-5 text-small text-ink-2">
            {notes.map((n) => (
              <li key={n}>{n}</li>
            ))}
          </ul>
        )}
        {limitations.length > 0 && (
          <div>
            <h4 className="mb-1 text-micro font-medium text-ink-2">Known limitations</h4>
            <ul className="list-disc space-y-1 pl-5 text-small text-ink-2">
              {limitations.map((l) => (
                <li key={l}>{l}</li>
              ))}
            </ul>
          </div>
        )}
        {methods.length > 0 && (
          <div>
            <h4 className="mb-1 text-micro font-medium text-ink-2">Methods applied</h4>
            <ul className="space-y-2">
              {[...new Set(methods)].map((id) => {
                const m = METHODS[id];
                return (
                  <li key={id} className="text-small">
                    <p className="font-medium text-ink">{m.name}</p>
                    <p className="text-ink-2">{m.what}</p>
                    <p className="text-ink-3">
                      Assumes: {m.assumptions.join(" ")} Missing values: {m.missing} Limits: {m.limitations.join(" ")}
                      {m.reference ? ` Reference: ${m.reference.label}.` : ""}
                    </p>
                  </li>
                );
              })}
            </ul>
          </div>
        )}
        <div>
          <div className="mb-1 flex flex-wrap items-center justify-between gap-2">
            <h4 className="text-micro font-medium text-ink-2">Underlying observations</h4>
            <button
              type="button"
              className="inline-flex items-center gap-1 text-micro font-medium text-accent hover:underline"
              onClick={() =>
                downloadCsv(
                  `${fileStem}.csv`,
                  ["record_id", "indicator", "place", "valid_from", "valid_to", "value", "unit", "kind", "provider", "dataset", "retrieved_at", "flags"],
                  sorted.map((r) => [r.id, r.indicator.code, r.location.name ?? r.location.country ?? "", r.time.validFrom, r.time.validTo ?? "", r.value, r.unit, r.kind, r.source.providerId, r.source.datasetId, r.time.retrievedAt, r.quality.flags.join("; ")]),
                )
              }
            >
              <Download className="size-3.5" aria-hidden="true" /> Download CSV ({records.length} rows)
            </button>
          </div>
          <div className="max-h-56 overflow-auto rounded-control border border-line bg-surface">
            <table className="w-full border-collapse font-mono text-micro">
              <thead className="sticky top-0 bg-surface-2 text-left text-ink-3">
                <tr>
                  <th scope="col" className="px-2 py-1 font-medium">Valid</th>
                  {byDataset.size > 1 && <th scope="col" className="px-2 py-1 font-medium">Series</th>}
                  <th scope="col" className="px-2 py-1 text-right font-medium">Value ({def?.unitLabel ?? first.unit})</th>
                  <th scope="col" className="px-2 py-1 font-medium">Kind</th>
                  <th scope="col" className="px-2 py-1 font-medium">Flags</th>
                </tr>
              </thead>
              <tbody>
                {sorted
                  .slice(-300)
                  .reverse()
                  .map((r) => (
                    <tr key={r.id} className="border-t border-line">
                      <td className="px-2 py-1 text-ink-2">{formatValidTime(r)}</td>
                      {byDataset.size > 1 && <td className="px-2 py-1 text-ink-2">{r.location.name ?? r.location.country}</td>}
                      <td className="px-2 py-1 text-right text-ink">{formatValue(r.value)}</td>
                      <td className="px-2 py-1 text-ink-2">{DATA_KINDS[r.value === null ? "unavailable" : r.kind].label}</td>
                      <td className="px-2 py-1 text-ink-3">{r.quality.flags.join("; ")}</td>
                    </tr>
                  ))}
              </tbody>
            </table>
          </div>
          {records.length > 300 && <p className="mt-1 font-mono text-micro text-ink-3">Showing the latest 300 rows; the CSV has all {records.length}.</p>}
        </div>
      </div>
    </details>
  );
}
