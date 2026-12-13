"use client";

import { useState } from "react";
import { MapPin } from "lucide-react";
import { useWorkspace, describeRange } from "@/components/workspace/workspace-context";
import { Button } from "@/components/ui/button";
import { DateRangePicker } from "@/components/ui/date-range-picker";
import { Dialog } from "@/components/ui/dialog";
import { LocationForm } from "@/components/ui/geo-panel";

/** The place and time range for the current view. Shared state: every page sees the same values. */
export function ContextBar() {
  const { location, range, setRange } = useWorkspace();
  const [open, setOpen] = useState(false);
  return (
    <div className="mb-5 flex flex-col gap-3 rounded-panel border border-line bg-surface p-3 lg:flex-row lg:items-start lg:justify-between">
      <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-2">
        <MapPin className="size-4 shrink-0 text-ink-3" aria-hidden="true" />
        <p className="min-w-0 text-body">
          <span className="text-ink-3">Place: </span>
          {location ? (
            <span className="font-medium text-ink">
              {location.name}{" "}
              <span className="tabular font-mono text-small font-normal text-ink-3">
                {location.lat.toFixed(4)}, {location.lon.toFixed(4)}
              </span>
            </span>
          ) : (
            <span className="text-ink-2">none selected</span>
          )}
          <span className="text-ink-3"> · {describeRange(range)}</span>
        </p>
        <Button size="sm" variant="secondary" onClick={() => setOpen(true)}>
          {location ? "Change place" : "Choose a place"}
        </Button>
      </div>
      <DateRangePicker value={range} onChange={setRange} />
      <Dialog
        open={open}
        onClose={() => setOpen(false)}
        title="Choose a place"
        description="Type coordinates for now. Search by place name arrives with the geocoding source in Phase 3."
      >
        <LocationForm onDone={() => setOpen(false)} />
      </Dialog>
    </div>
  );
}
