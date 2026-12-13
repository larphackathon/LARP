/**
 * Tiny trend line for a table row. Decorative context only: the row prints the value, period and
 * source beside it, so the sparkline is hidden from assistive technology. Gaps stay gaps.
 */
export function Sparkline({ points, width = 96, height = 24, label }: { points: { t: string; v: number | null }[]; width?: number; height?: number; label?: string }) {
  const vals = points.map((p) => p.v).filter((v): v is number => v !== null);
  if (vals.length < 2) return <span className="inline-block font-mono text-micro text-ink-3">no series</span>;
  const lo = Math.min(...vals);
  const hi = Math.max(...vals);
  const span = hi - lo || 1;
  const step = width / Math.max(1, points.length - 1);
  let d = "";
  let pen = false;
  points.forEach((p, i) => {
    if (p.v === null) {
      pen = false;
      return;
    }
    const x = i * step;
    const y = height - 2 - ((p.v - lo) / span) * (height - 4);
    d += `${pen ? "L" : "M"}${x.toFixed(1)},${y.toFixed(1)}`;
    pen = true;
  });
  const lastIdx = points.findLastIndex((p) => p.v !== null);
  const lx = lastIdx * step;
  const ly = height - 2 - (((points[lastIdx].v as number) - lo) / span) * (height - 4);
  return (
    <svg width={width} height={height} aria-hidden="true" className="overflow-visible" role="presentation">
      {label && <title>{label}</title>}
      <path d={d} fill="none" stroke="var(--cat-1)" strokeWidth={1.5} />
      <circle cx={lx} cy={ly} r={2.5} fill="var(--cat-1)" />
    </svg>
  );
}
