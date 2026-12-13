"use client";

import { useId, useMemo, useState } from "react";
import { getIndicator } from "@/core/indicators";
import { getSource } from "@/core/sources";
import { Button } from "@/components/ui/button";
import { Label, Select, TextInput } from "@/components/ui/controls";
import { KindGlyph } from "@/components/ui/kind-badge";
import { Panel } from "@/components/ui/panel";
import { Skeleton } from "@/components/ui/skeleton";
import { EmptyState } from "@/components/ui/states";
import { useApiMany } from "@/lib/use-api";
import type { ObservationsResponse } from "@/lib/api-types";
import { formatValue } from "@/lib/format";

const OWID_INDICATORS = ["co2_emissions_per_capita", "renewable_share_electricity", "carbon_intensity_electricity", "co2_emissions_total"] as const;
const CODE = /^([A-Z]{3}|OWID_[A-Z]{3,4})$/;
const DEFAULT = "OWID_WRL, NPL, IND, CHN, USA";

function parseCodes(s: string) {
  return [...new Set(s.split(",").map((x) => x.trim().toUpperCase()).filter(Boolean))];
}

/**
 * Country comparison from Our World in Data (Global Carbon Budget, Ember). Each bar shows the
 * country's latest year with data; years can differ between countries and are always printed.
 * One hue, one shared zero-based scale, values written beside every bar.
 */
export function CountryComparison() {
  const id = useId();
  const [indicator, setIndicator] = useState<(typeof OWID_INDICATORS)[number]>("co2_emissions_per_capita");
  const [input, setInput] = useState(DEFAULT);
  const [codes, setCodes] = useState(parseCodes(DEFAULT));
  const invalid = useMemo(() => parseCodes(input).filter((c) => !CODE.test(c)), [input]);
  const ind = getIndicator(indicator)!;
  const src = getSource("owid")!;
  const urls = codes.map((c) => `/api/observations?indicator=${indicator}&mode=current&country=${encodeURIComponent(c)}`);
  const { loading, results } = useApiMany<ObservationsResponse>(urls);
  const rows = codes.map((code, i) => {
    const r = results[i];
    const rec = r?.ok ? (r.data.records.at(-1) ?? null) : null;
    return { code, rec, error: r && !r.ok ? r.error : r?.ok && !rec ? (r.data.unavailableReason ?? "No data for this code.") : undefined };
  });
  const max = Math.max(0, ...rows.map((r) => r.rec?.value ?? 0));

  return (
    <Panel
      id="comparison"
      title={`${ind.name}: latest year by country`}
      description="Annual national figures, estimated from energy statistics rather than measured. Each bar states its own year."
      className="xl:col-span-12"
      footer={
        <p className="font-mono text-micro text-ink-3">
          <span className="text-ink-2">Source</span>{" "}
          <a href={src.attributionUrl} className="underline decoration-line-strong underline-offset-2 hover:text-accent" target="_blank" rel="noreferrer">
            {src.attribution}
          </a>
        </p>
      }
    >
      <div className="mb-4 flex flex-col gap-4 md:flex-row md:items-end">
        <div className="md:w-80">
          <Label htmlFor={`${id}-ind`}>Indicator</Label>
          <Select id={`${id}-ind`} value={indicator} onChange={(e) => setIndicator(e.target.value as typeof indicator)}>
            {OWID_INDICATORS.map((c) => (
              <option key={c} value={c}>
                {getIndicator(c)!.name} ({getIndicator(c)!.unitLabel})
              </option>
            ))}
          </Select>
        </div>
        <form
          className="flex flex-1 items-end gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            if (!invalid.length) setCodes(parseCodes(input).slice(0, 12));
          }}
        >
          <div className="flex-1">
            <Label htmlFor={`${id}-codes`}>Countries: ISO 3166-1 alpha-3 codes, OWID_WRL for the world (up to 12)</Label>
            <TextInput id={`${id}-codes`} value={input} onChange={(e) => setInput(e.target.value)} className="font-mono" aria-invalid={invalid.length > 0} />
          </div>
          <Button type="submit" size="sm" variant="secondary">
            Compare
          </Button>
        </form>
      </div>
      {invalid.length > 0 && <p className="mb-2 text-small text-danger">Not a valid code: {invalid.join(", ")}</p>}
      {codes.length === 0 ? (
        <EmptyState title="No countries chosen">Add at least one code above.</EmptyState>
      ) : (
        <>
          <ul className="divide-y divide-line" aria-label={`${ind.name} by country, in ${ind.unitLabel}`} aria-busy={loading}>
            {rows.map(({ code, rec, error }) => {
              const pct = rec?.value != null && max > 0 ? Math.max(0.5, (rec.value / max) * 100) : 0;
              return (
                <li key={code} className="grid grid-cols-[8rem_minmax(0,1fr)_10rem] items-center gap-3 py-1.5 text-small">
                  <span className="truncate text-ink" title={code}>
                    {rec?.location.name ?? code}
                  </span>
                  {loading ? (
                    <Skeleton className="h-4 w-full" />
                  ) : (
                    <span className="relative h-4" aria-hidden="true">
                      {pct > 0 && <span className="absolute inset-y-0 left-0 rounded-r-[4px] bg-[var(--series-observed)]" style={{ width: `${pct}%` }} />}
                    </span>
                  )}
                  <span className="font-mono text-micro text-ink-2">
                    {loading ? (
                      "loading"
                    ) : rec && rec.value !== null ? (
                      <span className="flex items-center gap-1.5">
                        <KindGlyph kind={rec.kind} />
                        {formatValue(rec.value)} · {rec.time.validFrom.slice(0, 4)}
                      </span>
                    ) : (
                      <span className="flex items-center gap-1.5" title={error}>
                        <KindGlyph kind="unavailable" /> no data
                      </span>
                    )}
                  </span>
                </li>
              );
            })}
          </ul>
          <p className="mt-2 font-mono text-micro text-ink-3">
            Unit: {ind.unitLabel}. Bars share one scale from zero. Historical (annual records). Hover “no data” for the reason.
          </p>
        </>
      )}
    </Panel>
  );
}
