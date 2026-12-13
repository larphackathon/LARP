"use client";

import { useState } from "react";
import { ChevronDown, CircleAlert, Loader2 } from "lucide-react";
import { KindBadge } from "@/components/ui/kind-badge";
import { cn } from "@/lib/cn";
import type { ClientLayer, LayersResponse } from "./map-types";

export type LayerStatus = { state: "idle" | "loading" | "ready" | "error"; message?: string };

function temporalText(l: ClientLayer): string {
  const t = l.temporal;
  if (t.type === "daily") return `Daily from ${t.earliest}${l.latestDate ? `; newest complete day usually ${l.latestDate}` : ""}`;
  if (t.type === "annual") return `Yearly, ${t.firstYear} to ${t.lastYear}`;
  if (t.type === "static") return t.period;
  return t.note;
}

/** Everything a reader needs to judge a layer. Shared by the layer list and the legend. */
export function LayerFacts({ layer }: { layer: ClientLayer }) {
  return (
    <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-micro">
      <dt className="text-ink-3">Shows</dt>
      <dd className="text-ink-2">{layer.description}</dd>
      <dt className="text-ink-3">Type</dt>
      <dd className="text-ink-2">{layer.productLabel}</dd>
      <dt className="text-ink-3">Dataset</dt>
      <dd className="text-ink-2">{layer.dataset}</dd>
      <dt className="text-ink-3">Resolution</dt>
      <dd className="text-ink-2">{layer.resolution}</dd>
      <dt className="text-ink-3">Coverage</dt>
      <dd className="text-ink-2">{layer.coverage}</dd>
      <dt className="text-ink-3">Time</dt>
      <dd className="text-ink-2">{temporalText(layer)}</dd>
      <dt className="text-ink-3">Licence</dt>
      <dd className="text-ink-2">{layer.licence}</dd>
      <dt className="text-ink-3">Credit</dt>
      <dd className="text-ink-2">{layer.attribution}</dd>
      {layer.limitations.length > 0 && (
        <>
          <dt className="text-ink-3">Limits</dt>
          <dd>
            <ul className="list-disc space-y-0.5 pl-4 text-ink-2">
              {layer.limitations.map((x) => (
                <li key={x}>{x}</li>
              ))}
            </ul>
          </dd>
        </>
      )}
    </dl>
  );
}

export function LayerPanel({
  data,
  active,
  status,
  onToggle,
}: {
  data: LayersResponse;
  active: string[];
  status: Record<string, LayerStatus>;
  onToggle: (id: string) => void;
}) {
  const [open, setOpen] = useState<string | null>(null);
  return (
    <div className="space-y-4">
      {data.groups.map((g) => {
        const layers = data.layers.filter((l) => l.group === g.id);
        if (!layers.length) return null;
        return (
          <fieldset key={g.id}>
            <legend className="text-small font-semibold text-ink">{g.label}</legend>
            <p className="mb-1.5 text-micro text-ink-3">{g.description}</p>
            <ul className="divide-y divide-line rounded-control border border-line">
              {layers.map((l) => {
                const on = active.includes(l.id);
                const st = status[l.id];
                const placeholder = l.render === "placeholder";
                const inputId = `layer-${l.id}`;
                return (
                  <li key={l.id} className={cn("px-2.5 py-2", on && "bg-accent-soft/60")}>
                    <div className="flex items-start gap-2">
                      <input
                        id={inputId}
                        type="checkbox"
                        className="mt-1 size-4 accent-[var(--accent)]"
                        checked={on}
                        disabled={placeholder}
                        onChange={() => onToggle(l.id)}
                        aria-describedby={`${inputId}-meta`}
                      />
                      <div className="min-w-0 flex-1">
                        <label htmlFor={inputId} className={cn("block text-small font-medium", placeholder ? "text-ink-3" : "text-ink")}>
                          {l.name}
                        </label>
                        <div id={`${inputId}-meta`} className="mt-0.5 flex flex-wrap items-center gap-1.5">
                          {placeholder ? <KindBadge kind="unavailable" compact /> : <KindBadge kind={l.kind} compact />}
                          <span className="text-micro text-ink-3">{l.productLabel}</span>
                          {on && st?.state === "loading" && (
                            <span className="inline-flex items-center gap-1 text-micro text-ink-3">
                              <Loader2 className="size-3 animate-spin" aria-hidden="true" /> Loading
                            </span>
                          )}
                          {on && st?.state === "error" && (
                            <span className="inline-flex items-center gap-1 text-micro text-danger">
                              <CircleAlert className="size-3" aria-hidden="true" /> Problem
                            </span>
                          )}
                        </div>
                        {l.render === "placeholder" && <p className="mt-1 text-micro text-ink-3">Not available: {l.reason}</p>}
                        {on && st?.state === "error" && st.message && <p className="mt-1 text-micro text-danger">{st.message}</p>}
                      </div>
                      <button
                        type="button"
                        className="rounded-control p-1 text-ink-3 hover:bg-surface-2 hover:text-ink"
                        aria-expanded={open === l.id}
                        aria-controls={`${inputId}-facts`}
                        onClick={() => setOpen(open === l.id ? null : l.id)}
                      >
                        <ChevronDown className={cn("size-4 transition-transform", open === l.id && "rotate-180")} aria-hidden="true" />
                        <span className="sr-only">About {l.name}</span>
                      </button>
                    </div>
                    {open === l.id && (
                      <div id={`${inputId}-facts`} className="mt-2 border-t border-line pt-2">
                        <LayerFacts layer={l} />
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          </fieldset>
        );
      })}
      <p className="text-micro text-ink-3">At most one country layer and one sample-point layer show at a time, so colours never mix. Imagery layers can be stacked (up to three).</p>
    </div>
  );
}
