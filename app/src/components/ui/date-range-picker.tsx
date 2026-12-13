"use client";

import { useId, useState } from "react";
import { RANGE_PRESETS, type DateRange } from "@/components/workspace/workspace-context";
import { cn } from "@/lib/cn";
import { Button } from "./button";
import { TextInput } from "./controls";

/**
 * Date-range selector: presets as a segmented control plus a validated custom range.
 * Invalid custom ranges are explained inline and never applied.
 */
export function DateRangePicker({
  value,
  onChange,
  className,
}: {
  value: DateRange;
  onChange: (r: DateRange) => void;
  className?: string;
}) {
  const id = useId();
  const [customOpen, setCustomOpen] = useState(value.preset === "custom");
  const [from, setFrom] = useState(value.from ?? "");
  const [to, setTo] = useState(value.to ?? "");
  const [error, setError] = useState<string | null>(null);

  const apply = () => {
    if (!from || !to) return setError("Choose both a start and an end date.");
    if (from > to) return setError("The start date must be on or before the end date.");
    if (from < "1850-01-01") return setError("The earliest record in the platform (GISTEMP) starts in 1880.");
    setError(null);
    onChange({ preset: "custom", from, to });
  };

  return (
    <div className={cn("min-w-0", className)}>
      <div role="group" aria-label="Time range" className="flex flex-wrap gap-1">
        {RANGE_PRESETS.map((p) => (
          <button
            key={p.value}
            type="button"
            aria-pressed={value.preset === p.value}
            onClick={() => {
              setCustomOpen(false);
              setError(null);
              onChange({ preset: p.value });
            }}
            className={cn(
              "h-8 rounded-control border px-2.5 text-small transition-colors",
              value.preset === p.value
                ? "border-accent bg-accent text-on-accent"
                : "border-line-strong bg-surface text-ink-2 hover:text-ink",
            )}
          >
            {p.label}
          </button>
        ))}
        <button
          type="button"
          aria-expanded={customOpen}
          aria-controls={`${id}-custom`}
          aria-pressed={value.preset === "custom"}
          onClick={() => setCustomOpen((o) => !o)}
          className={cn(
            "h-8 rounded-control border px-2.5 text-small transition-colors",
            value.preset === "custom"
              ? "border-accent bg-accent text-on-accent"
              : "border-line-strong bg-surface text-ink-2 hover:text-ink",
          )}
        >
          Custom
        </button>
      </div>
      {customOpen && (
        <div id={`${id}-custom`} className="mt-2 flex flex-wrap items-end gap-2">
          <div>
            <label htmlFor={`${id}-from`} className="mb-1 block text-micro text-ink-3">
              From
            </label>
            <TextInput
              id={`${id}-from`}
              type="date"
              value={from}
              onChange={(e) => setFrom(e.target.value)}
              aria-invalid={!!error}
              className="h-8 w-40"
            />
          </div>
          <div>
            <label htmlFor={`${id}-to`} className="mb-1 block text-micro text-ink-3">
              To
            </label>
            <TextInput
              id={`${id}-to`}
              type="date"
              value={to}
              onChange={(e) => setTo(e.target.value)}
              aria-invalid={!!error}
              className="h-8 w-40"
            />
          </div>
          <Button size="sm" variant="primary" onClick={apply}>
            Apply range
          </Button>
          {error && (
            <p role="alert" className="w-full text-small text-danger">
              {error}
            </p>
          )}
        </div>
      )}
    </div>
  );
}
