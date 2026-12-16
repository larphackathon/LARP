// Copies MapLibre's browser module and web-worker script into public/vendor so the browser loads them from
// our own origin under fixed, versioned URLs. MapLibre 6 resolves its worker relative to its own module
// file, which bundlers do not emit; serving the main module from a known URL also lets the map page start
// downloading it from the HTML (<link rel="modulepreload">) instead of after the page's code has run.
// Runs before `dev` and `build` (npm pre-scripts); plain Node so it works on Windows too.
import { copyFileSync, mkdirSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const root = dirname(dirname(fileURLToPath(import.meta.url)));
const dist = join(dirname(require.resolve("maplibre-gl/package.json")), "dist");
const outDir = join(root, "public", "vendor");
mkdirSync(outDir, { recursive: true });
for (const f of ["maplibre-gl.mjs", "maplibre-gl-worker.mjs"]) copyFileSync(join(dist, f), join(outDir, f));
console.log("maplibre module and worker copied to public/vendor/");
