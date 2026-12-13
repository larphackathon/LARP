import type { ProvenanceRecord } from "@/core/provenance";

/**
 * Display helpers. Times are stored in UTC; they are shown in the place's time zone when we know
 * it (from place search), otherwise in UTC with the zone written out.
 */
export function formatTime(iso: string, timeZone?: string, withTime = true): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  const opts: Intl.DateTimeFormatOptions = withTime
    ? { year: "numeric", month: "short", day: "numeric", hour: "2-digit", minute: "2-digit", hour12: false, timeZone: timeZone ?? "UTC", timeZoneName: "short" }
    : { year: "numeric", month: "short", day: "numeric", timeZone: timeZone ?? "UTC" };
  try {
    return new Intl.DateTimeFormat("en-GB", opts).format(d);
  } catch {
    return new Intl.DateTimeFormat("en-GB", { ...opts, timeZone: "UTC" }).format(d);
  }
}

/** Describes the period a record covers, at the precision of its temporal resolution. */
export function formatValidTime(r: Pick<ProvenanceRecord, "time" | "temporalResolution">, timeZone?: string): string {
  const { validFrom } = r.time;
  switch (r.temporalResolution) {
    case "P1Y":
      return validFrom.slice(0, 4);
    case "P1M":
      return new Intl.DateTimeFormat("en-GB", { year: "numeric", month: "short", timeZone: "UTC" }).format(new Date(validFrom));
    case "P3M":
      return `${validFrom.slice(0, 7)} (3 months)`;
    case "P1D":
      return formatTime(validFrom, "UTC", false) + " (UTC day)";
    default:
      return formatTime(validFrom, timeZone);
  }
}

export function formatValue(v: number | null, digits?: number): string {
  if (v === null) return "—";
  const abs = Math.abs(v);
  const d = digits ?? (abs >= 1e6 ? 0 : abs >= 100 ? 0 : abs >= 10 ? 1 : 2);
  if (abs >= 1e9) return `${(v / 1e9).toFixed(2)} bn`;
  if (abs >= 1e6) return `${(v / 1e6).toFixed(2)} m`;
  return v.toLocaleString("en-GB", { maximumFractionDigits: d, minimumFractionDigits: 0 });
}
