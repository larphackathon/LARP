"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowRight, Search } from "lucide-react";
import { NAV_ITEMS } from "@/config/navigation";
import { INDICATORS } from "@/core/indicators";
import { SOURCES } from "@/core/sources";
import { Dialog } from "@/components/ui/dialog";
import { cn } from "@/lib/cn";

interface Result {
  id: string;
  group: "Pages" | "Indicators" | "Sources";
  label: string;
  detail: string;
  href: string;
  haystack: string;
}

const INDEX: Result[] = [
  ...NAV_ITEMS.map((i) => ({
    id: `page-${i.href}`,
    group: "Pages" as const,
    label: i.label,
    detail: i.description,
    href: i.href,
    haystack: [i.label, i.description, ...i.keywords].join(" ").toLowerCase(),
  })),
  ...INDICATORS.map((i) => ({
    id: `ind-${i.code}`,
    group: "Indicators" as const,
    label: i.name,
    detail: `${i.code} · ${i.unitLabel}`,
    href: `/explorer?q=${encodeURIComponent(i.code)}`,
    haystack: [i.name, i.code, i.category, i.explanation].join(" ").toLowerCase(),
  })),
  ...SOURCES.map((s) => ({
    id: `src-${s.id}`,
    group: "Sources" as const,
    label: s.name,
    detail: s.gives,
    href: `/methodology#source-${s.id}`,
    haystack: [s.name, s.provider, s.gives, s.id].join(" ").toLowerCase(),
  })),
];

/**
 * Search across pages, the indicator catalogue and the source catalogue.
 * Opens with the header button or Ctrl/Cmd + K. Arrow keys move, Enter opens.
 */
export function GlobalSearch() {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const [active, setActive] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setOpen(true);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  useEffect(() => {
    if (open) requestAnimationFrame(() => inputRef.current?.focus());
  }, [open]);

  const results = useMemo(() => {
    const terms = q.trim().toLowerCase().split(/\s+/).filter(Boolean);
    if (!terms.length) return INDEX.filter((r) => r.group === "Pages");
    return INDEX.filter((r) => terms.every((t) => r.haystack.includes(t))).slice(0, 12);
  }, [q]);

  const close = () => {
    setOpen(false);
    setQ("");
    setActive(0);
  };
  const go = (r: Result) => {
    close();
    router.push(r.href);
  };

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setActive((a) => Math.min(a + 1, results.length - 1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActive((a) => Math.max(a - 1, 0));
    } else if (e.key === "Enter" && results[active]) {
      e.preventDefault();
      go(results[active]);
    }
  };

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-haspopup="dialog"
        aria-label="Search pages, indicators and sources"
        className="flex h-10 min-w-0 items-center gap-2.5 rounded-control border border-line bg-surface px-3 text-small text-ink-3 shadow-card transition-colors hover:border-line-strong hover:text-ink-2 max-md:size-10 max-md:shadow-none max-md:justify-center max-md:border-transparent max-md:bg-transparent max-md:px-0 md:w-64 lg:w-96"
      >
        <Search className="size-4 shrink-0" aria-hidden="true" />
        <span className="truncate max-md:hidden">Search pages, indicators, sources</span>
        <kbd className="ml-auto hidden rounded-badge border border-line bg-surface-2 px-1.5 font-mono text-micro text-ink-3 lg:inline">Ctrl K</kbd>
      </button>
      <Dialog open={open} onClose={close} title="Search" placement="top" hideTitle className="overflow-hidden">
        <div className="-m-4">
          <div className="flex items-center gap-2 border-b border-line px-4">
            <Search className="size-4 shrink-0 text-ink-3" aria-hidden="true" />
            <input
              ref={inputRef}
              role="combobox"
              aria-expanded="true"
              aria-controls="search-results"
              aria-activedescendant={results[active] ? `opt-${results[active].id}` : undefined}
              aria-label="Search pages, indicators and sources"
              placeholder="Search pages, indicators, sources"
              value={q}
              onChange={(e) => {
                setQ(e.target.value);
                setActive(0);
              }}
              onKeyDown={onKeyDown}
              className="h-12 min-w-0 flex-1 bg-transparent text-body text-ink outline-none placeholder:text-ink-3"
            />
            <kbd className="hidden rounded-badge border border-line px-1 font-mono text-micro text-ink-3 sm:inline">Esc</kbd>
          </div>
          <ul id="search-results" role="listbox" aria-label="Results" className="max-h-[55vh] overflow-y-auto py-1.5">
            {results.length === 0 && (
              <li className="px-4 py-6 text-small text-ink-2">
                Nothing matches &ldquo;{q}&rdquo;. Try an indicator code such as pm25, or a source such as NASA.
              </li>
            )}
            {results.map((r, i) => {
              const header = i === 0 || results[i - 1].group !== r.group ? r.group : null;
              return (
                <li key={r.id} role="presentation">
                  {header && <p className="px-4 pt-2 pb-1 text-micro font-medium text-ink-3">{header}</p>}
                  <div
                    id={`opt-${r.id}`}
                    role="option"
                    aria-selected={i === active}
                    onMouseMove={() => setActive(i)}
                    onClick={() => go(r)}
                    className={cn(
                      "mx-1.5 flex cursor-pointer items-center gap-3 rounded-control px-2.5 py-2",
                      i === active ? "bg-accent-soft" : "",
                    )}
                  >
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-body text-ink">{r.label}</p>
                      <p className="truncate text-small text-ink-3">{r.detail}</p>
                    </div>
                    {i === active && <ArrowRight className="size-4 shrink-0 text-accent" aria-hidden="true" />}
                  </div>
                </li>
              );
            })}
          </ul>
        </div>
      </Dialog>
    </>
  );
}
