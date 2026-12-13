type Ring = number[][];
type Geom = { type: "Polygon"; coordinates: Ring[] } | { type: "MultiPolygon"; coordinates: Ring[][] } | null;

export interface PreviewShape {
  id: string;
  name: string;
  geometry: Geom;
}
export interface PreviewPoint {
  label: string;
  lat: number;
  lon: number;
  precisionM: number | null;
}

/**
 * Offline map preview (no tiles, no provider): target boundaries and evidence points with their stated
 * location uncertainty. Equirectangular, scaled by cos(latitude). Indicative boundaries (decision 033).
 */
export function AreaPreview({ shapes, points, className }: { shapes: PreviewShape[]; points: PreviewPoint[]; className?: string }) {
  const polys = shapes.flatMap((s) => (s.geometry ? (s.geometry.type === "Polygon" ? [s.geometry.coordinates] : s.geometry.coordinates) : []));
  const xs: number[] = [];
  const ys: number[] = [];
  for (const p of polys)
    for (const [x, y] of p[0] ?? []) {
      xs.push(x);
      ys.push(y);
    }
  for (const p of points) {
    xs.push(p.lon);
    ys.push(p.lat);
  }
  if (!xs.length) return <p className="text-small text-ink-3">No geometry to preview.</p>;
  const [w, e, s, n] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  const k = Math.cos((((s + n) / 2) * Math.PI) / 180);
  const W = 320;
  const spanX = Math.max((e - w) * k, 0.01);
  const spanY = Math.max(n - s, 0.01);
  const scale = (W - 20) / Math.max(spanX, spanY);
  const H = Math.round(spanY * scale + 20);
  const px = (lon: number) => 10 + (lon - w) * k * scale;
  const py = (lat: number) => 10 + (n - lat) * scale;
  const path = (poly: Ring[]) => poly.map((ring) => ring.map(([x, y], i) => `${i ? "L" : "M"}${px(x).toFixed(1)},${py(y).toFixed(1)}`).join("") + "Z").join("");
  const label = `Map preview: ${shapes.map((x) => x.name).join(", ") || "no target"}; ${points.length} evidence location${points.length === 1 ? "" : "s"}.`;
  return (
    <figure className={className}>
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={label} className="h-auto w-full max-w-[22rem] rounded-control border border-line bg-surface-2">
        {polys.map((p, i) => (
          <path key={i} d={path(p)} className="fill-accent/15 stroke-accent" strokeWidth={1.2} fillRule="evenodd" />
        ))}
        {points.map((p, i) => {
          const r = p.precisionM ? Math.max(2, (p.precisionM / 111_320) * scale) : 0;
          return (
            <g key={i}>
              {r > 3 && <circle cx={px(p.lon)} cy={py(p.lat)} r={r} className="fill-warning/15 stroke-warning" strokeDasharray="3 2" />}
              <circle cx={px(p.lon)} cy={py(p.lat)} r={3.5} className="fill-ink stroke-surface" strokeWidth={1.5} />
              <title>{`${p.label}${p.precisionM ? ` (±${p.precisionM} m)` : ""}`}</title>
            </g>
          );
        })}
      </svg>
      <figcaption className="mt-1 text-micro text-ink-3">
        Solid outline: target area. Dot: reported location; dashed circle: its stated uncertainty. Boundaries are indicative, not an official survey.
      </figcaption>
    </figure>
  );
}
