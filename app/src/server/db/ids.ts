import { createHash } from "node:crypto";

/**
 * Deterministic UUID (version-5 layout, SHA-1 of a namespaced key). Seed rows use it so running the
 * seed twice inserts nothing new, and tests can refer to a seeded row by its key.
 */
export function stableUuid(key: string): string {
  const h = createHash("sha1").update(`sachet:${key}`).digest();
  h[6] = (h[6] & 0x0f) | 0x50;
  h[8] = (h[8] & 0x3f) | 0x80;
  const x = h.subarray(0, 16).toString("hex");
  return `${x.slice(0, 8)}-${x.slice(8, 12)}-${x.slice(12, 16)}-${x.slice(16, 20)}-${x.slice(20)}`;
}

export function areaSlug(level: "country" | "province" | "district", name: string): string {
  return `np-${level}-${name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "")}`;
}
