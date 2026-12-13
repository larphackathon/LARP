import { DATA_KINDS, KIND_ORDER, type DisplayKind } from "@/core/data-kinds";
import { KindGlyph } from "@/components/ui/kind-badge";
import { cn } from "@/lib/cn";

/**
 * The evidence ledger: how many values on this screen are of each kind. It opens the
 * dashboard because what the data is matters as much as what it says.
 */
export function EvidenceLedger({ counts, sampleBlocks }: { counts: Partial<Record<DisplayKind, number>>; sampleBlocks: number }) {
  return (
    <section aria-labelledby="ledger-title" className="mb-5 rounded-panel border border-line bg-surface">
      <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-line px-4 py-2.5">
        <h2 id="ledger-title" className="text-h3 font-semibold">
          What you are looking at
        </h2>
        <p className="font-mono text-micro text-ink-3">
          {sampleBlocks} block{sampleBlocks === 1 ? "" : "s"} of sample data on this page, clearly marked
        </p>
      </div>
      <ul className="grid grid-cols-2 gap-px overflow-hidden rounded-b-panel bg-line sm:grid-cols-3 xl:grid-cols-6">
        {KIND_ORDER.map((k) => {
          const n = counts[k] ?? 0;
          return (
            <li key={k} className="flex flex-col gap-1 bg-surface px-4 py-3">
              <span className="flex items-center gap-2 text-small font-medium text-ink">
                <KindGlyph kind={k} size={11} />
                {DATA_KINDS[k].label}
              </span>
              <span className={cn("tabular font-mono text-h2", n ? "text-ink" : "text-ink-3")}>
                {n}
                <span className="sr-only"> values</span>
              </span>
              <span className="text-micro text-ink-3">{DATA_KINDS[k].meaning.split(".")[0]}.</span>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
