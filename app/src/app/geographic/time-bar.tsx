"use client";

import { useEffect, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, Pause, Play, ArrowLeftRight } from "lucide-react";
import { Button } from "@/components/ui/button";

export function shiftDay(d: string, n: number): string {
  const t = new Date(`${d}T00:00:00Z`);
  t.setUTCDate(t.getUTCDate() + n);
  return t.toISOString().slice(0, 10);
}

export interface AnnualControl {
  id: string;
  name: string;
  first: number;
  last: number;
  value: number | null;
  onChange: (y: number) => void;
}

/**
 * Time controls for temporal layers. Daily imagery shares one date; yearly layers each get a year
 * slider. Animation only steps through dates the provider actually publishes; it never invents
 * frames between them.
 */
export function TimeBar({
  daily,
  annual,
}: {
  daily: { date: string; earliest: string; latest: string; onChange: (d: string) => void; compare: string | null; onCompare: (d: string | null) => void } | null;
  annual: AnnualControl[];
}) {
  const [playing, setPlaying] = useState<null | "daily" | string>(null);
  const timer = useRef<ReturnType<typeof setInterval> | undefined>(undefined);
  const dailyRef = useRef(daily);
  const annualRef = useRef(annual);
  useEffect(() => {
    dailyRef.current = daily;
    annualRef.current = annual;
  });

  useEffect(() => {
    clearInterval(timer.current);
    if (!playing) return;
    const slow = window.matchMedia("(prefers-reduced-motion: reduce)").matches ? 3200 : 1800;
    if (playing === "daily") {
      const d = dailyRef.current!;
      const frames = Array.from({ length: 8 }, (_, i) => shiftDay(d.date, i - 7)).filter((x) => x >= d.earliest);
      let i = 0;
      d.onChange(frames[0]);
      timer.current = setInterval(() => {
        i += 1;
        if (i >= frames.length) return setPlaying(null);
        dailyRef.current?.onChange(frames[i]);
      }, slow);
    } else {
      const a = annualRef.current.find((x) => x.id === playing);
      if (!a) return setPlaying(null);
      const start = Math.max(a.first, (a.value ?? a.last) - 10);
      const end = a.value ?? a.last;
      let y = start;
      a.onChange(y);
      timer.current = setInterval(() => {
        y += 1;
        if (y > end) return setPlaying(null);
        annualRef.current.find((x) => x.id === playing)?.onChange(y);
      }, slow);
    }
    return () => clearInterval(timer.current);
  }, [playing]);

  if (!daily && !annual.length) return null;
  return (
    <div className="space-y-2.5">
      {daily && (
        <div className="flex flex-wrap items-end gap-2">
          <div>
            <label htmlFor="map-date" className="mb-1 block text-micro font-medium text-ink-2">
              Imagery date (UTC day)
            </label>
            <div className="flex items-center gap-1">
              <Button size="sm" variant="ghost" onClick={() => daily.onChange(shiftDay(daily.date, -1))} disabled={daily.date <= daily.earliest || playing !== null}>
                <ChevronLeft className="size-4" aria-hidden="true" />
                <span className="sr-only">Previous day</span>
              </Button>
              <input
                id="map-date"
                type="date"
                className="h-8 rounded-control border border-line-strong bg-surface px-2 font-mono text-small text-ink"
                value={daily.date}
                min={daily.earliest}
                max={daily.latest}
                onChange={(e) => e.target.value && daily.onChange(e.target.value)}
                disabled={playing !== null}
              />
              <Button size="sm" variant="ghost" onClick={() => daily.onChange(shiftDay(daily.date, 1))} disabled={daily.date >= daily.latest || playing !== null}>
                <ChevronRight className="size-4" aria-hidden="true" />
                <span className="sr-only">Next day</span>
              </Button>
            </div>
          </div>
          <Button size="sm" variant="secondary" onClick={() => setPlaying(playing === "daily" ? null : "daily")}>
            {playing === "daily" ? <Pause className="size-3.5" aria-hidden="true" /> : <Play className="size-3.5" aria-hidden="true" />}
            {playing === "daily" ? "Stop" : "Play last 8 days"}
          </Button>
          <div className="flex items-end gap-1">
            <div>
              <label htmlFor="map-compare" className="mb-1 block text-micro font-medium text-ink-2">
                Compare with
              </label>
              <input
                id="map-compare"
                type="date"
                className="h-8 rounded-control border border-line-strong bg-surface px-2 font-mono text-small text-ink"
                value={daily.compare ?? ""}
                min={daily.earliest}
                max={daily.latest}
                onChange={(e) => daily.onCompare(e.target.value || null)}
              />
            </div>
            {daily.compare && (
              <Button
                size="sm"
                variant="secondary"
                onClick={() => {
                  const a = daily.date;
                  daily.onChange(daily.compare!);
                  daily.onCompare(a);
                }}
              >
                <ArrowLeftRight className="size-3.5" aria-hidden="true" />
                Swap dates
              </Button>
            )}
          </div>
        </div>
      )}
      {annual.map((a) => (
        <div key={a.id} className="flex flex-wrap items-center gap-2">
          <label htmlFor={`year-${a.id}`} className="w-44 text-micro font-medium text-ink-2">
            {a.name}: <span className="font-mono text-ink">{a.value ?? "latest"}</span>
          </label>
          <input
            id={`year-${a.id}`}
            type="range"
            min={a.first}
            max={a.last}
            step={1}
            value={a.value ?? a.last}
            onChange={(e) => a.onChange(Number(e.target.value))}
            className="min-w-40 flex-1 accent-[var(--accent)]"
            disabled={playing !== null}
            aria-valuetext={String(a.value ?? a.last)}
          />
          <span className="font-mono text-micro text-ink-3">
            {a.first}–{a.last}
          </span>
          <Button size="sm" variant="ghost" onClick={() => setPlaying(playing === a.id ? null : a.id)}>
            {playing === a.id ? <Pause className="size-3.5" aria-hidden="true" /> : <Play className="size-3.5" aria-hidden="true" />}
            <span className="sr-only">{playing === a.id ? "Stop" : "Play the last 10 years"}</span>
          </Button>
        </div>
      ))}
    </div>
  );
}
