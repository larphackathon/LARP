import Link from "next/link";
import { SOURCES, type ConnectionState } from "@/core/sources";
import { KindBadge } from "@/components/ui/kind-badge";
import { cn } from "@/lib/cn";

const STATE_LABEL: Record<ConnectionState, string> = {
  not_connected: "Not connected",
  connected: "Connected",
  degraded: "Degraded",
  down: "Down",
};

/** Environmental monitoring status: one row per source, from the source catalogue. */
export function SourceHealthTable({ limit }: { limit?: number }) {
  const rows = limit ? SOURCES.slice(0, limit) : SOURCES;
  return (
    <div className="-mx-4 overflow-x-auto">
      <table className="w-full min-w-[34rem] border-collapse text-small">
        <thead>
          <tr className="border-y border-line bg-surface-2 text-left text-micro text-ink-3">
            <th scope="col" className="px-4 py-2 font-medium">Source</th>
            <th scope="col" className="px-2 py-2 font-medium">Kind</th>
            <th scope="col" className="px-2 py-2 font-medium">Status</th>
            <th scope="col" className="px-4 py-2 text-right font-medium">Phase</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((s) => (
            <tr key={s.id} className="border-b border-line last:border-b-0">
              <th scope="row" className="px-4 py-2 text-left font-normal">
                <Link href={`/methodology#source-${s.id}`} className="font-medium text-ink hover:text-accent hover:underline">
                  {s.name}
                </Link>
                <span className="block text-micro text-ink-3">{s.gives}</span>
              </th>
              <td className="px-2 py-2">
                <span className="flex flex-wrap gap-1">
                  {s.kinds.map((k) => (
                    <KindBadge key={k} kind={k} compact />
                  ))}
                </span>
              </td>
              <td className="px-2 py-2">
                <span className={cn("inline-flex items-center gap-1.5 whitespace-nowrap font-mono text-micro", s.connection === "connected" ? "text-positive" : "text-ink-2")}>
                  <span aria-hidden="true" className={cn("size-1.5 rounded-full", s.connection === "connected" ? "bg-positive" : "border border-ink-3")} />
                  {STATE_LABEL[s.connection]}
                </span>
              </td>
              <td className="px-4 py-2 text-right font-mono text-micro text-ink-2">
                {s.plannedPhase}
                {s.mode === "batch" && <span className="block text-ink-3">batch</span>}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
