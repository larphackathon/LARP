"use client";

import { X } from "lucide-react";
import { KindBadge } from "@/components/ui/kind-badge";
import type { LegendSpec } from "@/config/map-layers";
import type { ClientLayer } from "./map-types";

function Ramp({ legend }: { legend: Extract<LegendSpec, { type: "ramp" }> }) {
  const min = legend.stops[0].value;
  const max = legend.stops.at(-1)!.value;
  const grad = legend.stops.map((s) => `${s.color} ${((s.value - min) / (max - min)) * 100}%`).join(", ");
  return (
    <div>
      <div className="h-2.5 rounded-sm border border-line" style={{ background: `linear-gradient(to right, ${grad})` }} aria-hidden="true" />
      <div className="relative mt-0.5 h-4 font-mono text-micro text-ink-3">
        {legend.stops.map((s, i) => (
          <span
            key={s.value}
            className="absolute -translate-x-1/2 first:translate-x-0 last:-translate-x-full"
            style={{ left: `${((s.value - min) / (max - min)) * 100}%` }}
            aria-hidden={i % 2 === 1 && legend.stops.length > 5 ? true : undefined}
          >
            {i % 2 === 1 && legend.stops.length > 5 ? "" : s.value}
          </span>
        ))}
      </div>
      <p className="sr-only">
        Colour scale from {min} to {max} {legend.unitLabel}.
      </p>
      <p className="font-mono text-micro text-ink-3">{legend.unitLabel}</p>
      {legend.note && <p className="mt-0.5 text-micro text-ink-3">{legend.note}</p>}
    </div>
  );
}

export interface LegendEntry {
  layer: ClientLayer;
  opacity: number;
  /** What time the map shows for this layer, written out */
  timeLabel: string;
  noDataNote?: string;
}

export function Legend({ entries, onOpacity, onRemove }: { entries: LegendEntry[]; onOpacity: (id: string, v: number) => void; onRemove: (id: string) => void }) {
  if (!entries.length) return <p className="text-small text-ink-3">No layer is on. Choose one from the list to see what it shows.</p>;
  return (
    <ul className="space-y-3">
      {entries.map(({ layer, opacity, timeLabel, noDataNote }) => (
        <li key={layer.id} className="border-b border-line pb-3 last:border-b-0 last:pb-0">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <p className="text-small font-semibold text-ink">{layer.name}</p>
              <div className="mt-0.5 flex flex-wrap items-center gap-1.5">
                <KindBadge kind={layer.kind} compact />
                <span className="text-micro text-ink-3">{layer.productLabel}</span>
              </div>
            </div>
            <button type="button" onClick={() => onRemove(layer.id)} className="rounded-control p-1 text-ink-3 hover:bg-surface-2 hover:text-ink">
              <X className="size-4" aria-hidden="true" />
              <span className="sr-only">Turn off {layer.name}</span>
            </button>
          </div>
          <p className="mt-1 font-mono text-micro text-ink-2">Shown: {timeLabel}</p>
          <div className="mt-1.5">
            {layer.legend.type === "ramp" && <Ramp legend={layer.legend} />}
            {layer.legend.type === "classes" && (
              <ul className="space-y-0.5">
                {layer.legend.items.map((it) => (
                  <li key={it.label} className="flex items-center gap-2 text-micro text-ink-2">
                    <span className="inline-block size-3 shrink-0 rounded-sm border border-line" style={{ background: it.color }} aria-hidden="true" />
                    {it.label}
                  </li>
                ))}
                {layer.legend.note && <li className="text-micro text-ink-3">{layer.legend.note}</li>}
              </ul>
            )}
            {layer.legend.type === "provider" && (
              <div>
                {/* eslint-disable-next-line @next/next/no-img-element -- provider SVG legend served by our proxy */}
                <img src={`/api/map/legend/${layer.id}`} alt={`Colour scale for ${layer.name}, published by the data provider`} className="w-full max-w-xs rounded-sm bg-white p-1" loading="lazy" />
                {layer.legend.note && <p className="mt-0.5 text-micro text-ink-3">{layer.legend.note}</p>}
              </div>
            )}
            {layer.legend.type === "none" && <p className="text-micro text-ink-3">{layer.legend.note}</p>}
          </div>
          {noDataNote && <p className="mt-1 text-micro text-ink-3">{noDataNote}</p>}
          {layer.colourNote && <p className="mt-1 text-micro text-ink-3">{layer.colourNote}</p>}
          <label className="mt-1.5 flex items-center gap-2 text-micro text-ink-3">
            Opacity
            <input type="range" min={0.2} max={1} step={0.05} value={opacity} onChange={(e) => onOpacity(layer.id, Number(e.target.value))} className="flex-1 accent-[var(--accent)]" />
            <span className="w-8 text-right font-mono">{Math.round(opacity * 100)}%</span>
          </label>
          <p className="mt-0.5 font-mono text-micro text-ink-3">{layer.attribution}</p>
        </li>
      ))}
    </ul>
  );
}
