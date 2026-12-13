import { getIndicator } from "@/core/indicators";
import type { ProvenanceRecord } from "@/core/provenance";
import { getSource } from "@/core/sources";
import { stableId } from "@/adapters/shared/record";
import { formatValidTime as formatPeriod } from "@/lib/format";
import { mean, rankOf } from "./stats";

/**
 * Automated climate insights: fixed, versioned, reproducible rules over provenance records.
 * Same records in, same insights out (ids are hashes of rule, version and input record ids).
 *
 * An insight is a STATISTICAL DETECTION: it says what changed, where, when, against what, and
 * why the rule fired. It never states a cause and is never phrased as a warning. Every rule also
 * reports when it found nothing unusual, or could not run, so silence is never ambiguous.
 */

export interface InsightRule {
  id: string;
  version: number;
  name: string;
  /** The rule in one plain sentence, with its threshold */
  description: string;
}

export const RULES: Record<string, InsightRule> = {
  monthRank: {
    id: "record-rank-month",
    version: 1,
    name: "Latest month near the top or bottom of its record",
    description: "Ranks the latest published month against the same calendar month in every year of the record (at least 30 years). Fires when it ranks in the 3 highest or 3 lowest.",
  },
  yearRank: {
    id: "record-rank-year",
    version: 1,
    name: "Latest complete year near the top or bottom of its record",
    description: "Ranks the latest complete year against every year of the record (at least 30 years). Fires when it ranks in the 3 highest or 3 lowest.",
  },
  growthRange: {
    id: "growth-outside-recent-range",
    version: 1,
    name: "Year-over-year change outside the previous 10 years' range",
    description:
      "Compares the latest change from the same period a year earlier with the same change in each of the previous 10 years. Fires when it is larger than all 10 or smaller than all 10.",
  },
  windowRank: {
    id: "window-rank-same-season",
    version: 1,
    name: "Last 30 days compared with the same 30 days in previous years",
    description:
      "Computes the mean temperature (or total precipitation) of the last 30 complete days and of the same calendar window in each of the previous 10 years, all from the same reanalysis source. Fires when the latest window is the highest or lowest of all 11.",
  },
};

export interface Insight {
  id: string;
  rule: { id: string; version: number; name: string; description: string };
  /** Neutral headline: states the finding, never a cause or a warning */
  title: string;
  /** What changed */
  what: string;
  where: { name: string; scope: ProvenanceRecord["location"]["scope"]; country?: string; lat?: number | null; lon?: number | null };
  period: { from: string; to: string; label: string };
  measurement: { indicator: string; name: string; value: number; unitLabel: string; kind: ProvenanceRecord["kind"] };
  /** The comparison or baseline used */
  comparison: string;
  source: { sourceId: string; name: string; datasetId: string; attribution: string; url: string };
  /** Why the system identified it: the rule and the numbers */
  why: string;
  limitations: string[];
  recordIds: string[];
  detection: "statistical";
  /** Direction relative to the comparison, never good or bad */
  direction: "higher" | "lower";
}

export interface RuleRun {
  ruleId: string;
  version: number;
  name: string;
  target: string;
  outcome: "flagged" | "nothing_unusual" | "not_run";
  detail: string;
  insightId?: string;
}

export interface RuleOutput {
  run: RuleRun;
  insight?: Insight;
}

const COMMON_LIMITS = [
  "This is a statistical detection. It does not identify a cause and is not a forecast or a warning.",
];

function sourceOf(r: ProvenanceRecord): Insight["source"] {
  const s = getSource(r.source.providerId);
  return { sourceId: r.source.providerId, name: s?.name ?? r.source.providerId, datasetId: r.source.datasetId, attribution: r.source.attribution, url: r.source.attributionUrl ?? r.source.url };
}

function whereOf(r: ProvenanceRecord, fallback?: string): Insight["where"] {
  return { name: r.location.name ?? fallback ?? r.location.country ?? "Unknown place", scope: r.location.scope, country: r.location.country, lat: r.location.lat, lon: r.location.lon };
}

function ordinal(n: number): string {
  const s = ["th", "st", "nd", "rd"];
  const v = n % 100;
  return `${n}${s[(v - 20) % 10] ?? s[v] ?? s[0]}`;
}

function fmt(v: number, digits = 2): string {
  return Number(v.toFixed(digits)).toString();
}

function unitOf(r: ProvenanceRecord) {
  return getIndicator(r.indicator.code)?.unitLabel ?? r.unit;
}

function build(rule: InsightRule, parts: Omit<Insight, "id" | "rule" | "detection">): Insight {
  return { id: stableId([rule.id, rule.version, ...parts.recordIds]).replace("rec_", "ins_"), rule: { id: rule.id, version: rule.version, name: rule.name, description: rule.description }, detection: "statistical", ...parts };
}

function run(rule: InsightRule, target: string, outcome: RuleRun["outcome"], detail: string, insight?: Insight): RuleOutput {
  return { run: { ruleId: rule.id, version: rule.version, name: rule.name, target, outcome, detail, insightId: insight?.id }, insight };
}

const MIN_RECORD_YEARS = 30;
const RANK_LIMIT = 3;

/** Rule: rank of the latest value among the same calendar period across the record. */
export function rankRule(records: ProvenanceRecord[], resolution: "P1M" | "P1Y"): RuleOutput {
  const rule = resolution === "P1M" ? RULES.monthRank : RULES.yearRank;
  const recs = records.filter((r) => r.temporalResolution === resolution && r.value !== null);
  const target = recs[0] ? `${recs[0].indicator.name}, ${recs[0].location.name ?? recs[0].location.country ?? ""}` : "no data";
  const latest = recs.at(-1);
  if (!latest) return run(rule, target, "not_run", "No values were available from the source.");
  const peers = resolution === "P1M" ? recs.filter((r) => r.time.validFrom.slice(5, 7) === latest.time.validFrom.slice(5, 7)) : recs;
  if (peers.length < MIN_RECORD_YEARS) return run(rule, target, "not_run", `The record has ${peers.length} years for this period; at least ${MIN_RECORD_YEARS} are needed.`);
  const vals = peers.map((r) => r.value as number);
  const high = rankOf(latest.value as number, vals, true);
  const low = rankOf(latest.value as number, vals, false);
  const periodLabel = formatPeriod(latest);
  const first = peers[0].time.validFrom.slice(0, 4);
  const u = unitOf(latest);
  const what = resolution === "P1M" ? `${periodLabel} compared with every ${new Intl.DateTimeFormat("en-GB", { month: "long", timeZone: "UTC" }).format(new Date(latest.time.validFrom))} since ${first}` : `${periodLabel} compared with every year since ${first}`;
  if (high > RANK_LIMIT && low > RANK_LIMIT) return run(rule, target, "nothing_unusual", `${what}: ranks ${ordinal(high)} highest of ${peers.length}, outside the ${RANK_LIMIT} highest or lowest.`);
  const isHigh = high <= RANK_LIMIT;
  const rank = isHigh ? high : low;
  const insight = build(rule, {
    title: `${periodLabel}: ${rank === 1 ? (isHigh ? "highest" : "lowest") : `${ordinal(rank)} ${isHigh ? "highest" : "lowest"}`} ${latest.indicator.name.toLowerCase()} for ${resolution === "P1M" ? "that month" : "a year"} since ${first}`,
    what: `${latest.indicator.name} was ${fmt(latest.value as number)} ${u} in ${periodLabel}, the ${rank === 1 ? "" : `${ordinal(rank)} `}${isHigh ? "highest" : "lowest"} of ${peers.length} ${resolution === "P1M" ? "values for that calendar month" : "years"} in the record.`,
    where: whereOf(latest),
    period: { from: latest.time.validFrom, to: latest.time.validTo ?? latest.time.validFrom, label: periodLabel },
    measurement: { indicator: latest.indicator.code, name: latest.indicator.name, value: latest.value as number, unitLabel: u, kind: latest.kind },
    comparison: `${what}. Previous ${isHigh ? "highest" : "lowest"}: ${fmt(Math.max(...vals.filter((v, i) => peers[i] !== latest).map((v) => (isHigh ? v : -v))) * (isHigh ? 1 : -1))} ${u}.`,
    source: sourceOf(latest),
    why: `Rule ${rule.id} v${rule.version}: ranks ${ordinal(rank)} ${isHigh ? "highest" : "lowest"} of ${peers.length}, within the ${RANK_LIMIT} ${isHigh ? "highest" : "lowest"}.`,
    limitations: [...COMMON_LIMITS, ...latest.quality.limitations, "Ranks can change when the provider revises past values."],
    recordIds: peers.map((r) => r.id),
    direction: isHigh ? "higher" : "lower",
  });
  return run(rule, target, "flagged", insight.why, insight);
}

const GROWTH_YEARS = 10;

/**
 * Rule: the latest year-over-year change compared with the same change in each of the previous
 * 10 years. Works for monthly (same month a year earlier) and annual series.
 */
export function growthRangeRule(records: ProvenanceRecord[]): RuleOutput {
  const rule = RULES.growthRange;
  const recs = records.filter((r) => r.value !== null && (r.temporalResolution === "P1M" || r.temporalResolution === "P1Y"));
  const latest = recs.at(-1);
  const target = latest ? `${latest.indicator.name}, ${latest.location.name ?? latest.location.country ?? ""}` : "no data";
  if (!latest) return run(rule, target, "not_run", "No values were available from the source.");
  const byStart = new Map(recs.map((r) => [r.time.validFrom, r]));
  const yearBack = (r: ProvenanceRecord, n: number) => byStart.get(`${String(Number(r.time.validFrom.slice(0, 4)) - n).padStart(4, "0")}${r.time.validFrom.slice(4)}`);
  const changes: { year: number; delta: number; ids: string[] }[] = [];
  for (let k = 0; k <= GROWTH_YEARS; k++) {
    const cur = yearBack(latest, k);
    const prev = yearBack(latest, k + 1);
    if (!cur || !prev) return run(rule, target, "not_run", `Needs ${GROWTH_YEARS + 2} consecutive years for this period; ${Number(latest.time.validFrom.slice(0, 4)) - k - 1} or ${Number(latest.time.validFrom.slice(0, 4)) - k} is missing.`);
    changes.push({ year: Number(cur.time.validFrom.slice(0, 4)), delta: (cur.value as number) - (prev.value as number), ids: [cur.id, prev.id] });
  }
  const [now, ...past] = changes;
  const lo = Math.min(...past.map((c) => c.delta));
  const hi = Math.max(...past.map((c) => c.delta));
  const u = unitOf(latest);
  const periodLabel = formatPeriod(latest);
  const rangeText = `previous ${GROWTH_YEARS} years ranged from ${fmt(lo)} to ${fmt(hi)} ${u} (mean ${fmt(mean(past.map((c) => c.delta))!)})`;
  if (now.delta <= hi && now.delta >= lo) return run(rule, target, "nothing_unusual", `Change to ${periodLabel}: ${fmt(now.delta)} ${u}; ${rangeText}.`);
  const isHigh = now.delta > hi;
  const insight = build(rule, {
    title: `${latest.indicator.name}, ${latest.location.name ?? latest.location.country}: ${isHigh ? "largest" : "smallest"} year-over-year change in ${GROWTH_YEARS + 1} years`,
    what: `${latest.indicator.name} changed by ${now.delta > 0 ? "+" : ""}${fmt(now.delta)} ${u} from the same period a year earlier to ${periodLabel} (now ${fmt(latest.value as number)} ${u}). That change is ${isHigh ? "larger" : "smaller"} than in any of the previous ${GROWTH_YEARS} years.`,
    where: whereOf(latest),
    period: { from: yearBack(latest, 1)!.time.validFrom, to: latest.time.validTo ?? latest.time.validFrom, label: `${formatPeriod(yearBack(latest, 1)!)} to ${periodLabel}` },
    measurement: { indicator: latest.indicator.code, name: latest.indicator.name, value: latest.value as number, unitLabel: u, kind: latest.kind },
    comparison: `Year-over-year changes for the same period: ${rangeText}.`,
    source: sourceOf(latest),
    why: `Rule ${rule.id} v${rule.version}: ${fmt(now.delta)} ${u} is ${isHigh ? "above the highest" : "below the lowest"} of the previous ${GROWTH_YEARS} year-over-year changes (${fmt(isHigh ? hi : lo)} ${u}).`,
    limitations: [
      ...COMMON_LIMITS,
      ...latest.quality.limitations,
      "Ten years is a short reference; a single unusual year can reflect one-off events or revisions in the source data.",
    ],
    recordIds: changes.flatMap((c) => c.ids),
    direction: isHigh ? "higher" : "lower",
  });
  return run(rule, target, "flagged", insight.why, insight);
}

export const WINDOW_DAYS = 30;
export const WINDOW_YEARS = 10;
const WINDOW_MIN_COMPLETE = 0.8;

/**
 * Rule: last 30 complete days at a place vs the same calendar window in each of the previous 10
 * years. `windows[0]` is the latest window; each window holds daily records of one indicator
 * from one source. Precipitation is totalled, other indicators averaged.
 */
export function windowRankRule(windows: ProvenanceRecord[][], placeName: string): RuleOutput {
  const rule = RULES.windowRank;
  const firstRec = windows.find((w) => w.length)?.[0];
  const target = firstRec ? `${firstRec.indicator.name}, ${placeName}` : `${placeName}`;
  if (!firstRec || windows.length < WINDOW_YEARS + 1) return run(rule, target, "not_run", `Needs the latest window and ${WINDOW_YEARS} previous years; ${Math.max(0, windows.filter((w) => w.length).length - 1)} previous years were available.`);
  const isSum = firstRec.indicator.code === "precipitation_sum";
  if (windows.some((w) => w.some((r) => r.source.providerId !== firstRec.source.providerId || r.indicator.code !== firstRec.indicator.code))) {
    return run(rule, target, "not_run", "The windows come from different sources; they are not compared.");
  }
  const stats = windows.map((w) => {
    const vals = w.map((r) => r.value).filter((v): v is number => typeof v === "number");
    const ok = vals.length / WINDOW_DAYS >= WINDOW_MIN_COMPLETE;
    return { year: Number(w[0]?.time.validFrom.slice(0, 4)), value: ok ? (isSum ? vals.reduce((a, b) => a + b, 0) : mean(vals)!) : null, n: vals.length, recs: w };
  });
  if (stats.some((s) => s.value === null)) {
    const bad = stats.filter((s) => s.value === null).map((s) => s.year || "?");
    return run(rule, target, "not_run", `Fewer than ${WINDOW_MIN_COMPLETE * 100}% of days have values in the window for ${bad.join(", ")}.`);
  }
  const [now, ...past] = stats;
  const all = stats.map((s) => s.value as number);
  const high = rankOf(now.value as number, all, true);
  const low = rankOf(now.value as number, all, false);
  const u = getIndicator(firstRec.indicator.code)?.unitLabel ?? firstRec.unit;
  const from = now.recs[0].time.validFrom;
  const to = now.recs.at(-1)!.time.validTo ?? now.recs.at(-1)!.time.validFrom;
  const label = `${from.slice(0, 10)} to ${now.recs.at(-1)!.time.validFrom.slice(0, 10)} (UTC days)`;
  const what = isSum ? "total precipitation" : `mean ${firstRec.indicator.name.toLowerCase()}`;
  const pastText = `same window in ${past.at(-1)!.year}–${past[0].year}: ${fmt(Math.min(...past.map((p) => p.value as number)), 1)} to ${fmt(Math.max(...past.map((p) => p.value as number)), 1)} ${u}`;
  if (high > 1 && low > 1) return run(rule, target, "nothing_unusual", `Last ${WINDOW_DAYS} days: ${fmt(now.value as number, 1)} ${u}, ${ordinal(high)} highest of ${all.length}; ${pastText}.`);
  const isHigh = high === 1;
  const insight = build(rule, {
    title: `${placeName}: ${isHigh ? "highest" : "lowest"} ${what} for this time of year in ${all.length} years (reanalysis)`,
    what: `The ${what} over the last ${WINDOW_DAYS} complete days was ${fmt(now.value as number, 1)} ${u}, ${isHigh ? "higher" : "lower"} than the same calendar window in each of the previous ${WINDOW_YEARS} years.`,
    where: whereOf(firstRec, placeName),
    period: { from, to, label },
    measurement: { indicator: firstRec.indicator.code, name: `${WINDOW_DAYS}-day ${what}`, value: now.value as number, unitLabel: u, kind: firstRec.kind },
    comparison: `${pastText}. Each window from the same source and grid cell.`,
    source: sourceOf(firstRec),
    why: `Rule ${rule.id} v${rule.version}: ranks ${isHigh ? "highest" : "lowest"} of ${all.length} windows.`,
    limitations: [
      ...COMMON_LIMITS,
      ...firstRec.quality.limitations,
      "Eleven years is far shorter than a 30-year climate normal; this ranks recent weather, it does not measure climate change.",
      "Reanalysis is a model reconstruction for a grid cell, not a station measurement at the place.",
      "The most recent days may be revised as the reanalysis is finalised.",
    ],
    recordIds: stats.flatMap((s) => s.recs.map((r) => r.id)),
    direction: isHigh ? "higher" : "lower",
  });
  return run(rule, target, "flagged", insight.why, insight);
}
