import type * as MapLibre from "maplibre-gl";

/**
 * MapLibre GL JS, loaded from our own origin (public/vendor, copied by scripts/copy-maplibre-worker.mjs)
 * rather than from the page bundle. The URL is fixed per version, so the map page can preload it from its
 * HTML and browsers can cache it for a year (next.config.ts headers). Types still come from the package.
 *
 * Keep MAPLIBRE_VERSION equal to the installed maplibre-gl version: a test checks it.
 */
export const MAPLIBRE_VERSION = "6.22.0";
export const MAPLIBRE_URL = `/vendor/maplibre-gl.mjs?v=${MAPLIBRE_VERSION}`;
export const MAPLIBRE_WORKER_URL = `/vendor/maplibre-gl-worker.mjs?v=${MAPLIBRE_VERSION}`;

let loading: Promise<typeof MapLibre> | null = null;

/** Loads MapLibre once per page (browser only). A failed load can be retried by calling again. */
export function loadMapLibre(): Promise<typeof MapLibre> {
  loading ??= (import(/* webpackIgnore: true */ /* turbopackIgnore: true */ MAPLIBRE_URL) as Promise<typeof MapLibre>)
    .then((ml) => {
      ml.setWorkerUrl(`${location.origin}${MAPLIBRE_WORKER_URL}`);
      // Start the worker now rather than when the map is created, so its download overlaps the map's
      // setup (measured on a throttled phone: the worker request used to start ~450 ms later).
      ml.prewarm();
      return ml;
    })
    .catch((e: unknown) => {
      loading = null;
      throw e;
    });
  return loading;
}
