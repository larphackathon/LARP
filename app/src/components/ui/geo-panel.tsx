"use client";

import { useId, useState } from "react";
import { MapPin } from "lucide-react";
import { useWorkspace, type WorkspaceLocation } from "@/components/workspace/workspace-context";
import { Button } from "./button";
import { Label, TextInput } from "./controls";
import { useToast } from "./toast";

function formatCoord(v: number, pos: string, neg: string) {
  return `${Math.abs(v).toFixed(4)}° ${v >= 0 ? pos : neg}`;
}

/** Geographic information panel body: the selected place, or an invitation to choose one. */
export function GeoSummary({ location }: { location: WorkspaceLocation | null }) {
  if (!location) {
    return (
      <p className="flex items-start gap-2 text-small text-ink-2">
        <MapPin className="mt-0.5 size-4 shrink-0 text-ink-3" aria-hidden="true" />
        No place selected. Every module reacts to the place you choose.
      </p>
    );
  }
  return (
    <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 text-small">
      <dt className="text-ink-3">Place</dt>
      <dd className="font-medium text-ink">{location.name}</dd>
      <dt className="text-ink-3">Latitude</dt>
      <dd className="tabular font-mono text-ink">{formatCoord(location.lat, "N", "S")}</dd>
      <dt className="text-ink-3">Longitude</dt>
      <dd className="tabular font-mono text-ink">{formatCoord(location.lon, "E", "W")}</dd>
      <dt className="text-ink-3">Resolution</dt>
      <dd className="text-ink-2">Set by each source: station point or model grid cell</dd>
    </dl>
  );
}

const EXAMPLE: WorkspaceLocation = { name: "Kathmandu", lat: 27.7017, lon: 85.3206 };

/**
 * Sets the workspace place from typed coordinates. Name search arrives with the geocoding
 * adapter in Phase 3; until then coordinates are validated here and nothing is looked up.
 */
export function LocationForm({ onDone }: { onDone?: () => void }) {
  const id = useId();
  const { location, setLocation } = useWorkspace();
  const notify = useToast();
  const [name, setName] = useState(location?.name ?? "");
  const [lat, setLat] = useState(location ? String(location.lat) : "");
  const [lon, setLon] = useState(location ? String(location.lon) : "");
  const [errors, setErrors] = useState<{ lat?: string; lon?: string; name?: string }>({});

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const la = Number(lat);
    const lo = Number(lon);
    const next: typeof errors = {};
    if (!name.trim()) next.name = "Give the place a name so it can be labelled on every value.";
    if (lat.trim() === "" || !Number.isFinite(la) || la < -90 || la > 90) next.lat = "Latitude must be a number from -90 to 90.";
    if (lon.trim() === "" || !Number.isFinite(lo) || lo < -180 || lo > 180) next.lon = "Longitude must be a number from -180 to 180.";
    setErrors(next);
    if (Object.keys(next).length) return;
    setLocation({ name: name.trim(), lat: la, lon: lo });
    notify({ tone: "success", title: `Place set to ${name.trim()}`, body: "Modules will use it once their data sources are connected." });
    onDone?.();
  };

  return (
    <form onSubmit={submit} noValidate className="space-y-3">
      <div>
        <Label htmlFor={`${id}-name`}>Place name</Label>
        <TextInput
          id={`${id}-name`}
          value={name}
          onChange={(e) => setName(e.target.value)}
          aria-invalid={!!errors.name}
          aria-describedby={errors.name ? `${id}-name-err` : undefined}
          autoComplete="off"
        />
        {errors.name && (
          <p id={`${id}-name-err`} className="mt-1 text-small text-danger">
            {errors.name}
          </p>
        )}
      </div>
      <div className="grid grid-cols-2 gap-3">
        <div>
          <Label htmlFor={`${id}-lat`}>Latitude</Label>
          <TextInput
            id={`${id}-lat`}
            inputMode="decimal"
            value={lat}
            onChange={(e) => setLat(e.target.value)}
            aria-invalid={!!errors.lat}
            aria-describedby={errors.lat ? `${id}-lat-err` : undefined}
            className="font-mono"
          />
          {errors.lat && (
            <p id={`${id}-lat-err`} className="mt-1 text-small text-danger">
              {errors.lat}
            </p>
          )}
        </div>
        <div>
          <Label htmlFor={`${id}-lon`}>Longitude</Label>
          <TextInput
            id={`${id}-lon`}
            inputMode="decimal"
            value={lon}
            onChange={(e) => setLon(e.target.value)}
            aria-invalid={!!errors.lon}
            aria-describedby={errors.lon ? `${id}-lon-err` : undefined}
            className="font-mono"
          />
          {errors.lon && (
            <p id={`${id}-lon-err`} className="mt-1 text-small text-danger">
              {errors.lon}
            </p>
          )}
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <Button type="submit" variant="primary" size="sm">
          Use this place
        </Button>
        <Button
          size="sm"
          variant="ghost"
          onClick={() => {
            setName(EXAMPLE.name);
            setLat(String(EXAMPLE.lat));
            setLon(String(EXAMPLE.lon));
            setErrors({});
          }}
        >
          Fill example: Kathmandu
        </Button>
        {location && (
          <Button
            size="sm"
            variant="ghost"
            onClick={() => {
              setLocation(null);
              setName("");
              setLat("");
              setLon("");
              notify({ tone: "info", title: "Place cleared" });
              onDone?.();
            }}
          >
            Clear place
          </Button>
        )}
      </div>
    </form>
  );
}
