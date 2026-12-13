import "server-only";
import { and, asc, eq, ilike, sql } from "drizzle-orm";
import { getDb } from "@/server/db";
import { areas } from "@/server/db/schema";

/** Nepal's administrative areas (ARCHITECTURE D12). Geometry is returned only when asked for. */
export interface AreaSummary {
  id: string;
  slug: string;
  name: string;
  nameNe: string | null;
  level: string;
  parentId: string | null;
  pcode: string | null;
  bbox: [number, number, number, number] | null;
  boundarySource: string;
}

export interface AreaDetail extends AreaSummary {
  geometry: unknown;
  parent: AreaSummary | null;
  childCount: number;
}

type AreaRow = typeof areas.$inferSelect;
const summary = (r: AreaRow): AreaSummary => ({
  id: r.id,
  slug: r.slug,
  name: r.name,
  nameNe: r.nameNe,
  level: r.level,
  parentId: r.parentId,
  pcode: r.pcode,
  bbox: r.minLon === null || r.minLat === null || r.maxLon === null || r.maxLat === null ? null : [r.minLon, r.minLat, r.maxLon, r.maxLat],
  boundarySource: r.boundarySource,
});

export interface AreaQuery {
  level?: string;
  parent?: string;
  q?: string;
}

const COLUMNS = {
  id: areas.id,
  slug: areas.slug,
  name: areas.name,
  nameNe: areas.nameNe,
  level: areas.level,
  parentId: areas.parentId,
  pcode: areas.pcode,
  minLon: areas.minLon,
  minLat: areas.minLat,
  maxLon: areas.maxLon,
  maxLat: areas.maxLat,
  boundarySource: areas.boundarySource,
};

function where(q: AreaQuery) {
  return and(
    q.level ? eq(areas.level, q.level) : undefined,
    q.parent ? eq(areas.parentId, q.parent) : undefined,
    q.q ? ilike(areas.name, `%${q.q.replace(/[%_\\]/g, (c) => `\\${c}`)}%`) : undefined,
  );
}

export async function listAreas(q: AreaQuery = {}): Promise<AreaSummary[]> {
  const db = await getDb();
  const rows = await db.select(COLUMNS).from(areas).where(where(q)).orderBy(asc(areas.level), asc(areas.name));
  return rows.map((r) => summary({ ...r, geometry: null, createdAt: "", updatedAt: "" }));
}

/** GeoJSON FeatureCollection for the map. Properties carry the summary, never anything personal. */
export async function areasGeoJson(q: AreaQuery = {}) {
  const db = await getDb();
  const rows = await db.select().from(areas).where(where(q)).orderBy(asc(areas.name));
  return {
    type: "FeatureCollection" as const,
    features: rows.map((r) => ({ type: "Feature" as const, id: r.id, properties: summary(r), geometry: r.geometry })),
  };
}

export async function getArea(id: string): Promise<AreaDetail | null> {
  const db = await getDb();
  const [row] = await db.select().from(areas).where(eq(areas.id, id)).limit(1);
  if (!row) return null;
  const [parent] = row.parentId ? await db.select().from(areas).where(eq(areas.id, row.parentId)).limit(1) : [];
  const [{ n }] = await db.select({ n: sql<number>`count(*)::int` }).from(areas).where(eq(areas.parentId, id));
  return { ...summary(row), geometry: row.geometry, parent: parent ? summary(parent) : null, childCount: n };
}

export async function areaNames(): Promise<Map<string, string>> {
  const db = await getDb();
  const rows = await db.select({ id: areas.id, name: areas.name }).from(areas);
  return new Map(rows.map((r) => [r.id, r.name]));
}

// ---------- Prompt 5: area hierarchy for scope checks and geofencing ----------

export interface AreaNode {
  id: string;
  name: string;
  level: string;
  parentId: string | null;
  geometry: unknown;
  bbox: [number, number, number, number] | null;
}

let indexCache: { at: number; map: Map<string, AreaNode> } | null = null;

/** Every area with its geometry, cached for 10 minutes (85 rows today; boundaries change only by migration). */
export async function areaIndex(): Promise<Map<string, AreaNode>> {
  if (indexCache && Date.now() - indexCache.at < 600_000) return indexCache.map;
  const db = await getDb();
  const rows = await db.select().from(areas);
  const map = new Map(rows.map((r) => [r.id, { id: r.id, name: r.name, level: r.level, parentId: r.parentId, geometry: r.geometry, bbox: summary(r).bbox }]));
  indexCache = { at: Date.now(), map };
  return map;
}

/** Tests only. */
export function resetAreaIndex() {
  indexCache = null;
}

/** Parent, grandparent, ... up to the country. Stops on a cycle. */
export function ancestorsOf(index: Map<string, AreaNode>, id: string): string[] {
  const out: string[] = [];
  let cur = index.get(id)?.parentId ?? null;
  while (cur && !out.includes(cur) && out.length < 10) {
    out.push(cur);
    cur = index.get(cur)?.parentId ?? null;
  }
  return out;
}

/** Scope references for authorize(). Unknown ids are left out (and so can never be authorised). */
export async function areaRefs(ids: string[]): Promise<{ id: string; ancestors: string[] }[]> {
  const index = await areaIndex();
  return ids.filter((id) => index.has(id)).map((id) => ({ id, ancestors: ancestorsOf(index, id) }));
}
