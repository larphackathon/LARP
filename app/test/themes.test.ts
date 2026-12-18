import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { DEFAULT_THEME, THEMES, isThemeId, themeById, themeInitScript } from "@/config/themes";

/**
 * Themes. Reads the real src/app/globals.css, resolves each theme's tokens the way the browser does
 * (the :root block, then every later block whose selector names the theme), and checks WCAG 2.2
 * contrast for the pairs the interface actually uses. If a theme is added or edited and a pair falls
 * below its threshold, this fails.
 */

const css = readFileSync(new URL("../src/app/globals.css", import.meta.url), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");

function blocks(): { selectors: string[]; body: string }[] {
  const out: { selectors: string[]; body: string }[] = [];
  const re = /(^|\n)([^{}@/][^{}]*?)\{([^{}]*)\}/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(css))) {
    const selectors = m[2].split(",").map((s) => s.replace(/\/\*[\s\S]*?\*\//g, "").trim()).filter(Boolean);
    out.push({ selectors, body: m[3] });
  }
  return out;
}

function tokensFor(id: string): Record<string, string> {
  const t: Record<string, string> = {};
  for (const b of blocks()) {
    const applies = b.selectors.some((s) => s === ":root" || s === `[data-theme="${id}"]`);
    if (!applies) continue;
    for (const d of b.body.matchAll(/--([a-z0-9-]+)\s*:\s*([^;]+);/g)) t[d[1]] = d[2].replace(/\/\*.*?\*\//g, "").trim();
  }
  return t;
}

function lum(hex: string): number {
  const n = parseInt(hex.slice(1), 16);
  const c = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
}
function ratio(a: string, b: string): number {
  const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

// [foreground, background, minimum ratio, what it is]
const PAIRS: [string, string, number, string][] = [
  ["ink", "bg", 7, "body text on the page"],
  ["rail-ink", "rail", 7, "navigation rail labels"],
  ["rail-ink-2", "rail", 4.5, "inactive navigation items"],
  ["rail-ink-3", "rail", 4.5, "rail section labels and build note"],
  ["rail-accent", "rail", 3, "active navigation icon and marker"],
  ["ink-2", "bg", 4.5, "secondary text on the page"],
  ["ink", "surface", 7, "body text on panels"],
  ["ink-2", "surface", 4.5, "secondary text on panels"],
  ["ink-3", "surface", 4.5, "muted text on panels"],
  ["ink-3", "bg", 4.5, "muted text on the page"],
  ["ink-2", "surface-2", 4.5, "secondary text on insets"],
  ["accent", "surface", 4.5, "links and active labels"],
  ["accent", "bg", 4.5, "links on the page"],
  ["on-accent", "accent", 4.5, "text on primary buttons"],
  ["accent-strong", "accent-soft", 4.5, "active navigation item"],
  ["warning", "warning-soft", 4.5, "warning text"],
  ["warning", "surface", 4.5, "sample and stale labels"],
  ["danger", "danger-soft", 4.5, "error text"],
  ["danger", "surface", 4.5, "error labels"],
  ["positive", "surface", 4.5, "positive labels"],
  ["risk-low", "surface", 4.5, "low concern label"],
  ["risk-moderate", "surface", 3, "moderate concern glyph and label"],
  ["risk-high", "surface", 3, "high concern glyph and label"],
  ["risk-critical", "surface", 4.5, "critical concern label"],
  ["risk-insufficient", "surface", 4.5, "insufficient data label"],
  ["kind-observed", "surface", 4.5, "observed badge"],
  ["kind-modelled", "surface", 3, "modelled badge"],
  ["kind-forecast", "surface", 3, "forecast badge"],
  ["kind-ai", "surface", 3, "AI interpretation badge"],
  ["line-strong", "surface", 1.5, "control borders are visible"],
];

describe("theme registry", () => {
  it("has the four themes, unique ids, and a default that exists", () => {
    expect(THEMES.map((t) => t.id)).toEqual(["light", "dark", "midnight", "nature"]);
    expect(new Set(THEMES.map((t) => t.id)).size).toBe(THEMES.length);
    expect(isThemeId(DEFAULT_THEME)).toBe(true);
    expect(isThemeId("neon")).toBe(false);
    expect(themeById("nope").id).toBe(DEFAULT_THEME);
  });

  it("every theme has a token block in the stylesheet", () => {
    for (const t of THEMES) {
      const own = blocks().some((b) => b.selectors.includes(`[data-theme="${t.id}"]`));
      expect(own, `${t.id} has no [data-theme] block`).toBe(true);
    }
  });

  it("the pre-paint script knows every theme and its scheme, and never throws without storage", () => {
    const script = themeInitScript();
    for (const t of THEMES) expect(script).toContain(`"${t.id}":"${t.scheme}"`);
    expect(() => new Function("localStorage", "window", "document", script)(undefined, { matchMedia: () => ({ matches: false }) }, { documentElement: { setAttribute() {} } })).not.toThrow();
  });

  it("the script applies a saved theme and falls back to dark by OS preference", () => {
    const set: Record<string, string> = {};
    const doc = { documentElement: { setAttribute: (k: string, v: string) => (set[k] = v) } };
    const run = (saved: string | null, osDark: boolean) => {
      for (const k of Object.keys(set)) delete set[k];
      new Function("localStorage", "window", "document", themeInitScript())({ getItem: () => saved }, { matchMedia: () => ({ matches: osDark }) }, doc);
      return { ...set };
    };
    expect(run("midnight", false)).toEqual({ "data-theme": "midnight", "data-scheme": "dark" });
    expect(run("nature", true)).toEqual({ "data-theme": "nature", "data-scheme": "light" });
    expect(run("dawn", true)).toEqual({ "data-theme": "dark", "data-scheme": "dark" }); // a removed theme falls back to the OS preference
    expect(run(null, true)).toEqual({ "data-theme": "dark", "data-scheme": "dark" });
    expect(run(null, false)).toEqual({ "data-theme": "light", "data-scheme": "light" });
    expect(run("deleted-theme", false)["data-theme"]).toBe("light");
  });
});

describe.each(THEMES.map((t) => t.id))("contrast in theme %s", (id) => {
  const tokens = tokensFor(id);
  it("defines every colour the pairs use", () => {
    for (const [fg, bg] of PAIRS) {
      expect(tokens[fg], `--${fg}`).toMatch(/^#[0-9a-f]{6}$/i);
      expect(tokens[bg], `--${bg}`).toMatch(/^#[0-9a-f]{6}$/i);
    }
  });
  it.each(PAIRS)("%s on %s is at least %s:1 (%s)", (fg, bg, min) => {
    expect(ratio(tokens[fg], tokens[bg])).toBeGreaterThanOrEqual(min);
  });
});
