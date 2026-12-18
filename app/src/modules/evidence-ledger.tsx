"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { DATA_KINDS, KIND_ORDER, type DisplayKind } from "@/core/data-kinds";
import type { ProvenanceRecord } from "@/core/provenance";
import { KindGlyph } from "@/components/ui/kind-badge";
import { cn } from "@/lib/cn";

type Counts = Partial<Record<DisplayKind, number>>;

const LedgerCtx = createContext<{ report: (key: string, counts: Counts) => void; totals: Counts } | null>(null);

/** Collects counts of values by kind from every module on the page. */
export function LedgerProvider({ children }: { children: ReactNode }) {
  const [byKey, setByKey] = useState<Record<string, Counts>>({});
  const report = useCallback((key: string, counts: Counts) => {
    setByKey((prev) => (JSON.stringify(prev[key]) === JSON.stringify(counts) ? prev : { ...prev, [key]: counts }));
  }, []);
  const totals = useMemo(() => {
    const t: Counts = {};
    for (const c of Object.values(byKey)) for (const [k, n] of Object.entries(c)) t[k as DisplayKind] = (t[k as DisplayKind] ?? 0) + (n ?? 0);
    return t;
  }, [byKey]);
  return <LedgerCtx.Provider value={{ report, totals }}>{children}</LedgerCtx.Provider>;
}

/** Counts displayed values by kind; a null value counts as unavailable. */
export function countKinds(records: (ProvenanceRecord | null)[]): Counts {
  const c: Counts = {};
  for (const r of records) {
    const k: DisplayKind = r === null || r.value === null ? "unavailable" : r.kind;
    c[k] = (c[k] ?? 0) + 1;
  }
  return c;
}

/** A module calls this with the values it is showing. */
export function useLedgerReport(key: string, counts: Counts) {
  const ctx = useContext(LedgerCtx);
  const serial = JSON.stringify(counts);
  useEffect(() => {
    ctx?.report(key, JSON.parse(serial));
  }, [ctx, key, serial]);
}

/**
 * The evidence ledger: how many values on this screen are of each kind. It opens the
 * dashboard because what the data is matters as much as what it says.
 */
export function EvidenceLedger({ counts, note }: { counts?: Counts; note?: string }) {
  const ctx = useContext(LedgerCtx);
  const shown = counts ?? ctx?.totals ?? {};
  return (
    <section aria-labelledby="ledger-title" className="mb-6 rounded-panel border border-line bg-surface">
      <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-line px-4 py-2.5">
        <h2 id="ledger-title" className="text-h3 font-semibold">
          What you are looking at
        </h2>
        <p className="font-mono text-micro text-ink-3">{note ?? "Counts of the values on this page, by kind"}</p>
      </div>
      <ul className="grid grid-cols-2 gap-px overflow-hidden rounded-b-panel bg-line sm:grid-cols-3 xl:grid-cols-6" aria-live="polite">
        {KIND_ORDER.map((k) => {
          const n = shown[k] ?? 0;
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
