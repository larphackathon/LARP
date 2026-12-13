import "server-only";
import { z } from "zod";
import { HAZARD_TYPES, REPORT_CATEGORIES, VERIFICATION_STATUSES } from "@/server/db/schema";
import { listAreas } from "@/services/sachet/areas";
import { assessPlace, PlaceError } from "@/services/sachet/assess";
import { listSources } from "@/services/sachet/records";
import { findIncidents } from "@/services/sachet/map";
import { assessRoute, RouteError } from "@/services/sachet/route";
import { timeline } from "@/services/sachet/timeline";
import { ESTIMATE_NOTICE } from "@/core/sachet";
import { ROUTE_LIMITS } from "@/services/geo/spatial";
import type { SourceRef } from "../types";
import { registrySource } from "./records";
import type { ToolDef, ToolOutput } from "./index";

/**
 * Read-only Sachet tools for the assistant (ARCHITECTURE D9, Prompt 4). Each calls the same service as the
 * pages, with strict Zod arguments. None writes: assessPlace runs with store:false, the route check stores
 * nothing, and there is no tool for reports, verification or alerts. Results carry Sachet's notices so the
 * model can repeat them (estimate, not an official warning; DEMO records; unverified reports).
 */

const Uuid = z.string().uuid();
const Day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).describe("YYYY-MM-DD");
const NpLat = z.number().min(26).max(31);
const NpLon = z.number().min(80).max(89);

/** Citations for Sachet sources: the platform registry where the id exists there, otherwise the stored name. */
function sachetSources(list: { id: string; name: string; attribution?: string }[]): SourceRef[] {
  const out = new Map<string, SourceRef>();
  for (const s of list) {
    if (out.has(s.id)) continue;
    out.set(s.id, registrySource(s.id) ?? { sourceId: s.id, name: s.name, attribution: s.attribution, url: "/about#sources" });
  }
  return [...out.values()];
}

const RULES_FOR_MODEL =
  "Sachet assessments are system estimates, not official warnings. 'Low concern' is not a safety guarantee; 'insufficient_data' is not low concern. Records marked isDemo are fictional. Unverified reports are unverified. Historical records are context, not current events.";

function define<S extends z.ZodType>(d: ToolDef<S>): ToolDef<S> {
  return d;
}

export const SACHET_TOOLS = [
  define({
    name: "sachet_find_area",
    activity: "Looking up a Nepal district",
    description: "Find Sachet's areas in Nepal (provinces and districts) by name. Returns ids to use with sachet_assess_place. Local levels (palikas) and wards are not loaded.",
    schema: z.object({ query: z.string().trim().min(2).max(60), level: z.enum(["province", "district"]).optional() }),
    async run({ query, level }): Promise<ToolOutput> {
      const areas = (await listAreas({ q: query, level })).slice(0, 10);
      return {
        status: areas.length ? "ok" : "unavailable",
        data: { areas: areas.map((a) => ({ id: a.id, name: a.name, level: a.level, boundarySource: a.boundarySource })), note: "Boundaries are indicative (nepal-geojson, MIT), not an official survey. Local levels are not loaded." },
        sources: [],
        summary: areas.length ? `${areas.length} area${areas.length === 1 ? "" : "s"} for "${query}"` : `No Sachet area matches "${query}"`,
      };
    },
  }),

  define({
    name: "sachet_assess_place",
    activity: "Assessing hazards for a place in Nepal",
    description:
      "Sachet's per-hazard assessment for a Nepal district (areaId from sachet_find_area) or a point (lat, lon in Nepal): level, reason, factors with kind, source and time, missing inputs, confidence and expiry, plus a summary naming the hazard driving it. Read-only; nothing is stored.",
    schema: z
      .object({ areaId: Uuid.optional(), lat: NpLat.optional(), lon: NpLon.optional() })
      .refine((q) => (q.areaId ? q.lat === undefined && q.lon === undefined : q.lat !== undefined && q.lon !== undefined), { message: "give areaId, or lat and lon" }),
    async run({ areaId, lat, lon }): Promise<ToolOutput> {
      try {
        const r = await assessPlace(areaId ? { area: areaId } : { lat, lon }, { store: false });
        const used = r.inputs.filter((i) => i.status !== "unavailable").map((i) => ({ id: i.sourceId, name: i.sourceId }));
        return {
          status: r.summary.assessed ? "ok" : "partial",
          data: {
            place: r.place,
            summary: r.summary,
            assessments: r.assessments.map((a) => ({ hazard: a.hazard, level: a.level, reason: a.reason, factors: a.factors.slice(0, 6), missing: a.missing, confidence: a.confidence, confidenceReason: a.confidenceReason, validUntil: a.validUntil, ruleSet: `${a.ruleSet} v${a.ruleVersion}`, isDemo: a.isDemo })),
            inputs: r.inputs,
            rules: RULES_FOR_MODEL,
            notice: ESTIMATE_NOTICE,
          },
          sources: sachetSources(used),
          summary: `${r.place.areaName}: ${r.summary.assessed} of ${r.assessments.length} hazards levelled`,
        };
      } catch (e) {
        if (e instanceof PlaceError) return { status: "unavailable", data: { reason: e.message }, sources: [], summary: "Place not supported" };
        throw e;
      }
    },
  }),

  define({
    name: "sachet_list_incidents",
    activity: "Checking Sachet's incident records",
    description:
      "Public incident records in Sachet: verified incidents, historical records and labelled DEMO reports, with event date (or report date when the event date is unknown), verification status, rounded location and source. Real unverified reports are not public.",
    schema: z.object({
      areaId: Uuid.optional(),
      type: z.enum(REPORT_CATEGORIES).optional(),
      status: z.enum(VERIFICATION_STATUSES).optional(),
      from: Day.optional(),
      to: Day.optional(),
      limit: z.number().int().min(1).max(30).optional(),
    }),
    async run(q): Promise<ToolOutput> {
      const { total, incidents } = await findIncidents({ area: q.areaId, type: q.type, status: q.status, from: q.from, to: q.to ? `${q.to}T23:59:59.999Z` : undefined, limit: q.limit ?? 15 });
      return {
        status: incidents.length ? "ok" : "unavailable",
        data: {
          total,
          incidents: incidents.map((i) => ({ id: i.id, type: i.type, title: i.title, origin: i.origin, verificationStatus: i.verificationStatus, occurredAt: i.occurredAt, reportedAt: i.reportedAt, area: i.area?.name ?? null, location: i.location, source: i.source.name, isDemo: i.isDemo, demoLabel: i.demoLabel })),
          note: incidents.length ? RULES_FOR_MODEL : "No records in Sachet's sources match. That is not the same as no incidents.",
        },
        sources: sachetSources(incidents.map((i) => i.source)),
        summary: `${incidents.length} of ${total} records`,
      };
    },
  }),

  define({
    name: "sachet_route_exposure",
    activity: "Checking records along a route",
    description:
      "Exposure check along a manually drawn route in Nepal: coordinates as [lon, lat] pairs (straight lines, not road routing). Returns, per hazard, records within or near a buffer (with location uncertainty), district assessments along the way and stored inputs with freshness. It never says a route is safe.",
    schema: z.object({ coordinates: z.array(z.tuple([z.number(), z.number()])).min(2).max(ROUTE_LIMITS.maxPoints), bufferKm: z.number().min(0.1).max(10).optional() }),
    async run(q): Promise<ToolOutput> {
      try {
        const r = await assessRoute(q);
        return {
          status: "ok",
          data: {
            method: r.method,
            overview: r.overview,
            overall: r.overall,
            hazards: r.hazards.map((h) => ({ hazard: h.hazard, status: h.status, summary: h.summary, records: h.records.slice(0, 8), assessments: h.assessments, notAssessed: h.notAssessed, missing: h.missing })),
            limitations: r.limitations,
            noGuarantee: r.noGuarantee,
            comparison: r.comparison,
          },
          sources: sachetSources(r.hazards.flatMap((h) => h.records.map((x) => ({ id: x.source.name, name: x.source.name, attribution: x.source.attribution })))),
          summary: `${r.overview.lengthKm} km manual route: ${r.overall.status.replace(/_/g, " ")}`,
        };
      } catch (e) {
        if (e instanceof RouteError) return { status: "unavailable", data: { reason: e.reason }, sources: [], summary: "Route not valid" };
        throw e;
      }
    },
  }),

  define({
    name: "sachet_timeline",
    activity: "Reading Sachet's timeline",
    description: "Sachet's timeline: incidents at their event date, forecasts at their issue time, other inputs at their valid time and assessments when made, newest first, each labelled with which time it is.",
    schema: z.object({ areaId: Uuid.optional(), hazard: z.enum(HAZARD_TYPES).optional(), from: Day.optional(), to: Day.optional(), family: z.enum(["incident", "evidence", "assessment"]).optional(), limit: z.number().int().min(1).max(30).optional() }),
    async run(q): Promise<ToolOutput> {
      const r = await timeline({ area: q.areaId, hazard: q.hazard, from: q.from ? `${q.from}T00:00:00.000Z` : undefined, to: q.to ? `${q.to}T23:59:59.999Z` : undefined, family: q.family, limit: q.limit ?? 15, offset: 0 });
      return {
        status: r.items.length ? "ok" : "unavailable",
        data: { total: r.total, counts: r.counts, items: r.items.map(({ detail, ...i }) => ({ ...i, detail: detail.slice(0, 300) })), rules: RULES_FOR_MODEL },
        sources: sachetSources(r.items.filter((i) => i.family !== "assessment").map((i) => i.source)),
        summary: `${r.items.length} of ${r.total} timeline items`,
      };
    },
  }),

  define({
    name: "sachet_feed_health",
    activity: "Checking Sachet's data feeds",
    description: "State of each Sachet data source: connection (live, curated, placeholder, demo), feed state (healthy, degraded, stale, unavailable, unknown), last success and licence. A healthy feed never means there is no hazard.",
    schema: z.object({}),
    async run(): Promise<ToolOutput> {
      const s = await listSources();
      return {
        status: "ok",
        data: { sources: s.map((x) => ({ id: x.id, name: x.name, connection: x.connection, feed: x.feed, licence: x.licence, updateFrequency: x.updateFrequency })) },
        sources: sachetSources(s),
        summary: `${s.length} sources, ${s.filter((x) => x.feed.state === "healthy").length} healthy`,
      };
    },
  }),
];
