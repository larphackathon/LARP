"use client";

import { createContext, useContext, useMemo, useState, type ReactNode } from "react";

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

export type RangePreset = "7d" | "30d" | "1y" | "baseline" | "custom";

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
  { value: "baseline", label: "1991–2020", long: "1991–2020 baseline" },
];

export function describeRange(r: DateRange): string {
  if (r.preset === "custom") return `${r.from} to ${r.to}`;
  return RANGE_PRESETS.find((p) => p.value === r.preset)?.long ?? "";
}

interface WorkspaceState {
  location: WorkspaceLocation | null;
  setLocation: (l: WorkspaceLocation | null) => void;
  range: DateRange;
  setRange: (r: DateRange) => void;
}

const Ctx = createContext<WorkspaceState | null>(null);

export function WorkspaceProvider({ children }: { children: ReactNode }) {
  const [location, setLocation] = useState<WorkspaceLocation | null>(null);
  const [range, setRange] = useState<DateRange>({ preset: "30d" });
  const value = useMemo(() => ({ location, setLocation, range, setRange }), [location, range]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useWorkspace() {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error("useWorkspace must be used inside <WorkspaceProvider>");
  return ctx;
}
