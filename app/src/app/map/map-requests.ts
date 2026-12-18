import type { BBox } from "@/services/geo/geometry";

/**
 * The hazard map's request URLs and view keys in one place (no browser APIs, so tests and server code can
 * use them too).
 */

export const NEPAL_BOUNDS: BBox = [80.05, 26.34, 88.21, 30.45];

/** Snaps a view to a 0.5° grid (plus a margin) so small pans reuse the same request. */
function snapBox(b: BBox): number[] {
  const f = (v: number, up: boolean) => (up ? Math.ceil(v * 2) / 2 + 0.5 : Math.floor(v * 2) / 2 - 0.5);
  return [Math.max(75, f(b[0], false)), Math.max(20, f(b[1], false)), Math.min(95, f(b[2], true)), Math.min(35, f(b[3], true))];
}
const NEPAL_BOX = snapBox(NEPAL_BOUNDS);

/** The request box for all of Nepal. */
export const NEPAL_VIEW = NEPAL_BOX.join(",");

/**
 * The request key for a map view. Any view that contains the whole of Nepal asks for the same box, so the
 * first view, the fitted view and every zoomed-out view share one request (Sachet's records are all inside
 * Nepal, so a wider box returns the same records). Closer views ask for their own snapped box.
 */
export function viewKey(b: BBox): string {
  const s = snapBox(b);
  if (s[0] <= NEPAL_BOX[0] && s[1] <= NEPAL_BOX[1] && s[2] >= NEPAL_BOX[2] && s[3] >= NEPAL_BOX[3]) return NEPAL_VIEW;
  return s.join(",");
}

export const AREAS_URL = "/api/sachet/areas?level=district&format=geojson";
export const RISK_URL = "/api/sachet/map/risk";

export function incidentsUrl(f: { view: string; hazard?: string; from?: string; status?: string }): string {
  const qs = new URLSearchParams({ bbox: f.view, ...(f.hazard && { hazard: f.hazard }), ...(f.from && { from: f.from }), ...(f.status && { status: f.status }) }).toString();
  return `/api/sachet/map/features?layer=incidents&${qs}`;
}

export function evidenceUrl(view: string, hazard: string): string {
  return `/api/sachet/map/features?layer=evidence&bbox=${view}${hazard ? `&hazard=${hazard}` : ""}`;
}
