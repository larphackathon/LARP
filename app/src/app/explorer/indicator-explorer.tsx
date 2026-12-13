"use client";

import { useMemo, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { SearchX } from "lucide-react";
import { INDICATOR_CATEGORIES, INDICATORS, type IndicatorCategory, type IndicatorDefinition } from "@/core/indicators";
import { DATA_KINDS, type DataKind } from "@/core/data-kinds";
import { SOURCES, getSource } from "@/core/sources";
import { Button } from "@/components/ui/button";
import { FilterChips, SearchInput } from "@/components/ui/controls";
import { Dialog } from "@/components/ui/dialog";
import { KindBadge, KindGlyph } from "@/components/ui/kind-badge";
import { Panel } from "@/components/ui/panel";
import { SourceAttribution } from "@/components/ui/source-attribution";
import { EmptyState } from "@/components/ui/states";

const KINDS: DataKind[] = ["observed", "historical", "modelled", "forecast"];

/** Searchable, filterable indicator catalogue. The search term is kept in the URL (?q=). */
export function IndicatorExplorer() {
  const params = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const [q, setQ] = useState(params.get("q") ?? "");
  const [cats, setCats] = useState<IndicatorCategory[]>([]);
  const [kinds, setKinds] = useState<DataKind[]>([]);
  const [sources, setSources] = useState<string[]>([]);
  const [open, setOpen] = useState<IndicatorDefinition | null>(null);

  const updateQ = (v: string) => {
    setQ(v);
    const next = new URLSearchParams(params.toString());
    if (v) next.set("q", v);
    else next.delete("q");
    router.replace(`${pathname}${next.size ? `?${next}` : ""}`, { scroll: false });
  };

  const results = useMemo(() => {
    const terms = q.trim().toLowerCase().split(/\s+/).filter(Boolean);
    return INDICATORS.filter((i) => {
      const hay = [i.name, i.code, i.explanation, INDICATOR_CATEGORIES[i.category]].join(" ").toLowerCase();
      return (
        terms.every((t) => hay.includes(t)) &&
        (!cats.length || cats.includes(i.category)) &&
        (!kinds.length || i.kinds.some((k) => kinds.includes(k))) &&
        (!sources.length || i.sources.some((s) => sources.includes(s)))
      );
    });
  }, [q, cats, kinds, sources]);

  const filtered = q || cats.length || kinds.length || sources.length;
  const usedSources = SOURCES.filter((s) => INDICATORS.some((i) => i.sources.includes(s.id)));

  return (
    <div className="grid grid-cols-1 gap-5 lg:grid-cols-[17rem_minmax(0,1fr)]">
      <Panel id="filters" title="Filters" className="self-start lg:sticky lg:top-20" bodyClassName="space-y-4">
        <SearchInput id="explorer-search" label="Search indicators" placeholder="Name, code or topic" value={q} onValueChange={updateQ} />
        <FilterChips
          label="Category"
          options={(Object.keys(INDICATOR_CATEGORIES) as IndicatorCategory[]).map((c) => ({
            value: c,
            label: INDICATOR_CATEGORIES[c],
            count: INDICATORS.filter((i) => i.category === c).length,
          }))}
          selected={cats}
          onChange={setCats}
        />
        <FilterChips
          label="Data kind"
          options={KINDS.map((k) => ({ value: k, label: DATA_KINDS[k].label, icon: <KindGlyph kind={k} /> }))}
          selected={kinds}
          onChange={setKinds}
        />
        <FilterChips
          label="Source"
          options={usedSources.map((s) => ({ value: s.id, label: s.name }))}
          selected={sources}
          onChange={setSources}
        />
      </Panel>

      <Panel
        id="results"
        title={`${results.length} of ${INDICATORS.length} indicators`}
        description="Definitions from the shared indicator catalogue, with whether an operational source supplies each one today."
        footer={<SourceAttribution note="indicator catalogue (src/core/indicators)" />}
        actions={
          filtered ? (
            <Button
              size="sm"
              variant="ghost"
              onClick={() => {
                updateQ("");
                setCats([]);
                setKinds([]);
                setSources([]);
              }}
            >
              Reset filters
            </Button>
          ) : undefined
        }
      >
        <p className="sr-only" aria-live="polite">
          {results.length} indicators match.
        </p>
        {results.length === 0 ? (
          <EmptyState title="No indicator matches these filters" icon={SearchX}>
            Remove a filter or try a code such as <span className="font-mono">pm25</span>.
          </EmptyState>
        ) : (
          <ul className="-mx-4 divide-y divide-line border-y border-line">
            {results.map((i) => (
              <li key={i.code}>
                <button
                  type="button"
                  onClick={() => setOpen(i)}
                  className="grid w-full grid-cols-1 gap-2 px-4 py-3 text-left hover:bg-surface-2 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center"
                >
                  <span className="min-w-0">
                    <span className="block font-medium text-ink">{i.name}</span>
                    <span className="block font-mono text-micro text-ink-3">
                      {i.code} · {i.unitLabel} · {i.sources.map((s) => getSource(s)?.name).join(", ") || "no source chosen"}
                    </span>
                    <span className={`block font-mono text-micro ${i.status === "operational" ? "text-ink-2" : "text-warning"}`}>
                      {i.status === "operational" ? `Operational · ${i.availability.map((a) => a.replaceAll("_", " ")).join(", ")}` : `Pending: ${i.pendingReason}`}
                    </span>
                  </span>
                  <span className="flex flex-wrap gap-1 sm:justify-end">
                    {i.kinds.map((k) => (
                      <KindBadge key={k} kind={k} compact />
                    ))}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </Panel>

      <Dialog open={open !== null} onClose={() => setOpen(null)} title={open?.name ?? ""} description={open ? `${open.code} · UCUM unit ${open.unit}` : undefined}>
        {open && (
          <div className="space-y-4 text-small">
            <p className="text-body text-ink-2">{open.explanation}</p>
            <div>
              <h3 className="mb-1.5 text-micro font-medium text-ink-3">Data kinds</h3>
              <ul className="space-y-1">
                {open.kinds.map((k) => (
                  <li key={k} className="flex items-start gap-2">
                    <KindBadge kind={k} compact />
                    <span className="text-ink-2">{DATA_KINDS[k].meaning}</span>
                  </li>
                ))}
              </ul>
            </div>
            <div>
              <h3 className="mb-1.5 text-micro font-medium text-ink-3">Sources</h3>
              <ul className="space-y-2">
                {open.sources.map((id) => {
                  const s = getSource(id);
                  return s ? (
                    <li key={id}>
                      <p className="font-medium text-ink">{s.name}</p>
                      <p className="text-ink-2">
                        {s.licence}. {s.limits}.
                      </p>
                    </li>
                  ) : null;
                })}
              </ul>
            </div>
            <p className="rounded-control bg-surface-2 p-2.5 text-ink-2">No values yet: the adapters for these sources are built in Phase 2.</p>
          </div>
        )}
      </Dialog>
    </div>
  );
}
