"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import type { IndicatorFamily } from "@/core/indicators";

/**
 * The place and time range every module reacts to (requirements: "Location context").
 * Held in memory for the session; place search (/api/geocode) and typed coordinates write to it.
 */
export interface WorkspaceLocation {
  name: string;
  lat: number;
  lon: number;
  /** IANA zone from place search; times are shown in it when present */
  timezone?: string;
  country?: string;
}

export type RangePreset = "7d" | "30d" | "1y" | "10y" | "all" | "baseline" | "custom";

export interface DateRange {
  preset: RangePreset;
  /** YYYY-MM-DD, only for custom ranges */
  from?: string;
  to?: string;
}

export const RANGE_PRESETS: { value: Exclude<RangePreset, "custom">; label: string; long: string }[] = [
  { value: "7d", label: "7 days", long: "Last 7 days" },
  { value: "30d", label: "30 days", long: "Last 30 days" },
  { value: "1y", label: "1 year", long: "Last 12 months" },
  { value: "10y", label: "10 years", long: "Last 10 years" },
  { value: "all", label: "Full record", long: "Full record" },
  { value: "baseline", label: "1991–2020", long: "1991–2020 baseline" },
];

export function describeRange(r: DateRange): string {
  if (r.preset === "custom") return `${r.from} to ${r.to}`;
  return RANGE_PRESETS.find((p) => p.value === r.preset)?.long ?? "";
}

export type AvailabilityFilter = "all" | "operational" | "pending";
export type ResolutionFilter = "auto" | "daily" | "monthly" | "seasonal" | "annual";

/** Coordinated filters shared by the command center, analytics, comparison and insight views. */
export interface Filters {
  /** ISO 3166-1 alpha-3 codes, or OWID_WRL; at most 5 (the categorical palette) */
  countries: string[];
  /** Empty = all families */
  families: IndicatorFamily[];
  /** Selected indicator for single-indicator views, or null for the view's default */
  indicator: string | null;
  /** Source ids; empty = all */
  providers: string[];
  availability: AvailabilityFilter;
  resolution: ResolutionFilter;
}

export const DEFAULT_FILTERS: Filters = { countries: ["OWID_WRL"], families: [], indicator: null, providers: [], availability: "all", resolution: "auto" };
export const MAX_COUNTRIES = 5;

interface WorkspaceState {
  location: WorkspaceLocation | null;
  setLocation: (l: WorkspaceLocation | null) => void;
  range: DateRange;
  setRange: (r: DateRange) => void;
  filters: Filters;
  setFilters: (f: Partial<Filters>) => void;
  resetFilters: () => void;
}

/** Turns the shared period into dates for a dataset type, saying when the period had to be adapted. */
export function rangeFor(r: DateRange, dataset: "point" | "record", now = new Date()): { from?: string; to?: string; note?: string } {
  const ymd = (d: Date) => d.toISOString().slice(0, 10);
  const yesterday = new Date(now);
  yesterday.setUTCDate(yesterday.getUTCDate() - 1);
  const back = (days: number) => {
    const d = new Date(yesterday);
    d.setUTCDate(d.getUTCDate() - days);
    return ymd(d);
  };
  if (dataset === "point") {
    if (r.preset === "7d") return { from: back(6), to: ymd(yesterday) };
    if (r.preset === "30d") return { from: back(29), to: ymd(yesterday) };
    if (r.preset === "1y") return { from: back(364), to: ymd(yesterday) };
    if (r.preset === "custom" && r.from && r.to) {
      const days = (Date.parse(r.to) - Date.parse(r.from)) / 864e5;
      if (days <= 3 * 366) return { from: r.from, to: r.to };
      const f = new Date(`${r.to}T00:00:00Z`);
      f.setUTCDate(f.getUTCDate() - 3 * 366 + 1);
      return { from: ymd(f), to: r.to, note: "Daily point series are limited to about 3 years per request; showing the last 3 years of the chosen range." };
    }
    return { from: back(3 * 366 - 1), to: ymd(yesterday), note: "Daily point series are limited to about 3 years per request; showing the last 3 years." };
  }
  const y = now.getUTCFullYear();
  if (r.preset === "10y") return { from: `${y - 10}-01-01` };
  if (r.preset === "all") return {};
  if (r.preset === "baseline") return { from: "1991-01-01", to: "2020-12-31" };
  if (r.preset === "custom" && r.from && r.to) return { from: r.from, to: r.to };
  return { from: `${y - 10}-01-01`, note: "Monthly and yearly records need a longer view than days or months; showing the last 10 years." };
}

const STORE = "cip.filters.v1";

const Ctx = createContext<WorkspaceState | null>(null);

export function WorkspaceProvider({ children }: { children: ReactNode }) {
  const [location, setLocation] = useState<WorkspaceLocation | null>(null);
  const [range, setRange] = useState<DateRange>({ preset: "30d" });
  const [filters, setAll] = useState<Filters>(DEFAULT_FILTERS);
  // Filters survive navigation and reloads within the browser tab (sessionStorage), never sent anywhere.
  useEffect(() => {
    try {
      const raw = sessionStorage.getItem(STORE);
      // eslint-disable-next-line react-hooks/set-state-in-effect -- restoring client-only state after hydration
      if (raw) setAll({ ...DEFAULT_FILTERS, ...JSON.parse(raw) });
    } catch {
      /* ignore unreadable storage */
    }
  }, []);
  const setFilters = useCallback((f: Partial<Filters>) => {
    setAll((prev) => {
      const next = { ...prev, ...f, countries: (f.countries ?? prev.countries).slice(0, MAX_COUNTRIES) };
      try {
        sessionStorage.setItem(STORE, JSON.stringify(next));
      } catch {
        /* storage unavailable */
      }
      return next;
    });
  }, []);
  const resetFilters = useCallback(() => {
    setAll(DEFAULT_FILTERS);
    setRange({ preset: "30d" });
    try {
      sessionStorage.removeItem(STORE);
    } catch {
      /* storage unavailable */
    }
  }, []);
  const value = useMemo(() => ({ location, setLocation, range, setRange, filters, setFilters, resetFilters }), [location, range, filters, setFilters, resetFilters]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useWorkspace() {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error("useWorkspace must be used inside <WorkspaceProvider>");
  return ctx;
}
