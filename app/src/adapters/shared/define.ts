import { getSource } from "@/core/sources";
import type { ProvenanceRecord } from "@/core/provenance";
import { SourceClient, type SourceClientOptions } from "./client";
import { ProviderError } from "./resilience";
import type { DataAdapter, IndicatorQuery, QUERY_MODES } from "./types";

type Mode = (typeof QUERY_MODES)[number];

export interface AdapterSpec {
  id: string;
  /** indicator code → modes this adapter serves */
  serves: Record<string, Mode[]>;
  client: Omit<SourceClientOptions, "sourceId">;
  fetch(q: IndicatorQuery, client: SourceClient): Promise<ProvenanceRecord[]>;
  probe?(client: SourceClient): Promise<void>;
}

/** Wraps an adapter spec with the shared client, input checks and error normalisation. */
export function defineAdapter(spec: AdapterSpec): DataAdapter & { client: SourceClient } {
  const source = getSource(spec.id);
  if (!source) throw new Error(`Adapter ${spec.id} has no registry entry`);
  const client = new SourceClient({ sourceId: spec.id, ...spec.client });
  return {
    id: spec.id,
    client,
    describe: () => source,
    supports: (q) => spec.serves[q.indicator]?.includes(q.mode) ?? false,
    async fetch(q) {
      if (!spec.serves[q.indicator]?.includes(q.mode)) {
        throw new ProviderError("not_supported", `${source.name} does not supply ${q.indicator} in ${q.mode} mode`);
      }
      try {
        return await spec.fetch(q, client);
      } catch (e) {
        if (e instanceof ProviderError) {
          if (e.code === "bad_response") client.markBadResponse(e.message);
          throw e;
        }
        // Schema or programming errors: report as a bad response, never leak internals.
        client.markBadResponse("normalisation failed");
        console.error(`[data-engine] ${spec.id} normalisation error`, e instanceof Error ? e.message : e);
        throw new ProviderError("bad_response", "The provider's response could not be normalised");
      }
    },
    health: () => client.health(),
    probe: spec.probe ? () => spec.probe!(client) : undefined,
  };
}

/** Placeholder for sources that need credentials or a batch job. It never makes a request. */
export function placeholderAdapter(id: string, configured: boolean): DataAdapter {
  const source = getSource(id);
  if (!source) throw new Error(`Placeholder ${id} has no registry entry`);
  const reason =
    source.integration === "batch_only"
      ? `${source.name} will run as a scheduled batch job (Phase ${source.plannedPhase}); it is never called from a page request.`
      : configured
        ? `${source.authEnvVar} is set, but the ${source.name} adapter has not been built and tested yet, so no request is made.`
        : `${source.name} needs credentials (${source.authEnvVar ?? "an account"}) that are not configured, so no request is made.`;
  return {
    id,
    describe: () => source,
    supports: () => false,
    async fetch() {
      throw new ProviderError("credentials_missing", reason);
    },
    health: () => ({
      sourceId: id,
      integration: source.integration,
      status: "not_connected",
      breaker: "n/a",
      lastSuccessAt: null,
      lastFailureAt: null,
      lastError: null,
      consecutiveFailures: 0,
      requests: 0,
      cacheHits: 0,
      note: reason,
    }),
  };
}

export function requirePoint(q: IndicatorQuery): { lat: number; lon: number } {
  if (q.lat === undefined || q.lon === undefined) throw new ProviderError("not_supported", "Latitude and longitude are required");
  return { lat: round4(q.lat), lon: round4(q.lon) };
}

/** Rounds coordinates to 4 decimals (~11 m) so cache keys repeat and requests carry no false precision. */
export function round4(v: number) {
  return Math.round(v * 1e4) / 1e4;
}

export function todayUtc(now = new Date()): string {
  return now.toISOString().slice(0, 10);
}

export function shiftDate(ymd: string, days: number): string {
  const d = new Date(`${ymd}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}
