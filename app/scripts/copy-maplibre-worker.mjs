// Copies MapLibre's web-worker script into public/ so the browser can load it from our own origin.
// MapLibre 6 resolves its worker relative to its own module file, which bundlers do not emit.
// Runs before `dev` and `build` (npm pre-scripts); plain Node so it works on Windows too.
import { copyFileSync, mkdirSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const root = dirname(dirname(fileURLToPath(import.meta.url)));
const src = join(dirname(require.resolve("maplibre-gl/package.json")), "dist", "maplibre-gl-worker.mjs");
const outDir = join(root, "public", "vendor");
mkdirSync(outDir, { recursive: true });
copyFileSync(src, join(outDir, "maplibre-gl-worker.mjs"));
console.log("maplibre worker copied to public/vendor/");
