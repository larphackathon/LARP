"use client";

import { useId, useMemo, useState } from "react";
import { RotateCcw, X } from "lucide-react";
import { INDICATOR_FAMILIES, INDICATORS, type IndicatorFamily } from "@/core/indicators";
import { SOURCES } from "@/core/sources";
import { Button } from "@/components/ui/button";
import { FilterChips, Label, Select, TextInput } from "@/components/ui/controls";
import { DateRangePicker } from "@/components/ui/date-range-picker";
import { useApi } from "@/lib/use-api";
import { cn } from "@/lib/cn";
import { CATEGORICAL } from "@/components/charts/chart-kit";
import { describeRange, MAX_COUNTRIES, useWorkspace, type AvailabilityFilter, type ResolutionFilter } from "./workspace-context";

export type FilterKey = "countries" | "families" | "indicator" | "providers" | "availability" | "resolution" | "period";

interface EntitiesResponse {
  status: "ok" | "unavailable";
  entities: { code: string; name: string }[];
  reason?: string;
}

const CODE = /^([A-Z]{3}|OWID_[A-Z]{3,4})$/;

/** Shared country lookup for names (falls back to the code when the list is unavailable). */
export function useCountryNames() {
  const { data } = useApi<EntitiesResponse>("/api/entities");
  return useMemo(() => new Map((data?.entities ?? []).map((e) => [e.code, e.name])), [data]);
}

/**
 * Searchable country selector. The list comes from /api/entities (the countries present in the
 * OWID dataset). If that list cannot load, typed ISO codes still work. Each chosen country keeps
 * its colour slot for as long as it stays selected.
 */
function CountryPicker() {
  const id = useId();
  const { filters, setFilters } = useWorkspace();
  const { status, data } = useApi<EntitiesResponse>("/api/entities");
  const [q, setQ] = useState("");
  const list = data?.entities ?? [];
  const names = new Map(list.map((e) => [e.code, e.name]));
  const full = filters.countries.length >= MAX_COUNTRIES;
  const add = (code: string) => {
    if (!filters.countries.includes(code) && !full) setFilters({ countries: [...filters.countries, code] });
    setQ("");
  };
  const matches = q.trim()
    ? list.filter((e) => e.name.toLowerCase().includes(q.trim().toLowerCase()) || e.code.toLowerCase() === q.trim().toLowerCase()).slice(0, 8)
    : [];
  const typedCode = q.trim().toUpperCase();
  return (
    <div className="min-w-0">
      <Label htmlFor={`${id}-c`}>
        Countries <span className="font-normal text-ink-3">(up to {MAX_COUNTRIES}; OWID_WRL is the world)</span>
      </Label>
      <div className="flex flex-wrap items-center gap-1.5">
        {filters.countries.map((c, i) => (
          <span key={c} className="inline-flex h-7 items-center gap-1.5 rounded-badge border border-line-strong bg-surface px-2 text-small text-ink">
            <span className="inline-block size-2.5 rounded-full" style={{ background: CATEGORICAL[i] }} aria-hidden="true" />
            {names.get(c) ?? c}
            <button type="button" aria-label={`Remove ${names.get(c) ?? c}`} onClick={() => setFilters({ countries: filters.countries.filter((x) => x !== c) })} className="text-ink-3 hover:text-ink">
              <X className="size-3.5" aria-hidden="true" />
            </button>
          </span>
        ))}
        <div className="relative min-w-[12rem] flex-1">
          <TextInput
            id={`${id}-c`}
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder={full ? "Remove one to add another" : status === "ready" && data?.status === "ok" ? "Search countries" : "Type an ISO code, e.g. KEN"}
            disabled={full}
            autoComplete="off"
            className="h-8"
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                if (matches[0]) add(matches[0].code);
                else if (CODE.test(typedCode)) add(typedCode);
              }
            }}
            aria-describedby={`${id}-hint`}
          />
          {(matches.length > 0 || (q && CODE.test(typedCode) && !names.size)) && (
            <ul className="absolute z-20 mt-1 max-h-60 w-full overflow-auto rounded-control border border-line bg-surface py-1 shadow-overlay" role="listbox" aria-label="Matching countries">
              {matches.map((m) => (
                <li key={m.code} role="option" aria-selected={false}>
                  <button type="button" className="flex w-full justify-between px-2.5 py-1 text-left text-small hover:bg-surface-2" onClick={() => add(m.code)}>
                    {m.name} <span className="font-mono text-micro text-ink-3">{m.code}</span>
                  </button>
                </li>
              ))}
              {!matches.length && (
                <li role="option" aria-selected={false}>
                  <button type="button" className="w-full px-2.5 py-1 text-left text-small hover:bg-surface-2" onClick={() => add(typedCode)}>
                    Add code {typedCode}
                  </button>
                </li>
              )}
            </ul>
          )}
        </div>
      </div>
      <p id={`${id}-hint`} className="mt-1 font-mono text-micro text-ink-3">
        {status === "ready" && data?.status === "unavailable" ? `Country list unavailable (${data.reason}); typed ISO codes still work.` : "Country-level values come from Our World in Data (annual national figures)."}
      </p>
    </div>
  );
}

/**
 * One filter bar for every analytical page. Each page lists the filters that affect it; the
 * values are shared, so moving between pages keeps the same selection.
 */
export function FilterBar({ show, className, note }: { show: FilterKey[]; className?: string; note?: string }) {
  const id = useId();
  const { filters, setFilters, resetFilters, range, setRange } = useWorkspace();
  const has = (k: FilterKey) => show.includes(k);
  const providerOptions = SOURCES.filter((s) => s.category !== "geocoding" && INDICATORS.some((i) => i.sources.includes(s.id)));
  const active: string[] = [];
  if (has("countries")) active.push(`${filters.countries.length} ${filters.countries.length === 1 ? "country" : "countries"}`);
  if (has("families") && filters.families.length) active.push(filters.families.map((f) => INDICATOR_FAMILIES[f]).join(", "));
  if (has("providers") && filters.providers.length) active.push(`${filters.providers.length} provider${filters.providers.length > 1 ? "s" : ""}`);
  if (has("availability") && filters.availability !== "all") active.push(filters.availability === "operational" ? "connected only" : "not yet connected only");
  if (has("resolution") && filters.resolution !== "auto") active.push(filters.resolution);
  if (has("period")) active.push(describeRange(range));

  return (
    <section aria-label="Filters" className={cn("mb-5 rounded-panel border border-line bg-surface p-3", className)}>
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        {has("countries") && <CountryPicker />}
        {has("period") && (
          <div className="min-w-0">
            <p className="mb-1 text-small font-medium text-ink-2">Historical period</p>
            <DateRangePicker value={range} onChange={setRange} />
          </div>
        )}
        {has("families") && (
          <FilterChips<IndicatorFamily>
            label="Indicator category"
            options={(Object.keys(INDICATOR_FAMILIES) as IndicatorFamily[]).map((f) => ({ value: f, label: INDICATOR_FAMILIES[f] }))}
            selected={filters.families}
            onChange={(families) => setFilters({ families })}
          />
        )}
        {has("providers") && (
          <FilterChips<string>
            label="Data provider"
            options={providerOptions.map((s) => ({ value: s.id, label: s.name }))}
            selected={filters.providers}
            onChange={(providers) => setFilters({ providers })}
          />
        )}
        {(has("availability") || has("resolution") || has("indicator")) && (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {has("availability") && (
              <div>
                <Label htmlFor={`${id}-av`}>Data availability</Label>
                <Select id={`${id}-av`} value={filters.availability} onChange={(e) => setFilters({ availability: e.target.value as AvailabilityFilter })}>
                  <option value="all">All indicators</option>
                  <option value="operational">Connected sources only</option>
                  <option value="pending">Not yet connected only</option>
                </Select>
              </div>
            )}
            {has("resolution") && (
              <div>
                <Label htmlFor={`${id}-res`}>Temporal resolution</Label>
                <Select id={`${id}-res`} value={filters.resolution} onChange={(e) => setFilters({ resolution: e.target.value as ResolutionFilter })}>
                  <option value="auto">As published</option>
                  <option value="daily">Daily</option>
                  <option value="monthly">Monthly</option>
                  <option value="seasonal">Seasonal (DJF, MAM, JJA, SON)</option>
                  <option value="annual">Annual</option>
                </Select>
              </div>
            )}
          </div>
        )}
      </div>
      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-line pt-2">
        <p className="font-mono text-micro text-ink-3" aria-live="polite">
          <span className="text-ink-2">Showing</span> {active.join(" · ") || "everything"}
          {note ? ` · ${note}` : ""}
        </p>
        <Button size="sm" variant="ghost" onClick={resetFilters}>
          <RotateCcw className="size-3.5" aria-hidden="true" /> Reset filters
        </Button>
      </div>
    </section>
  );
}
