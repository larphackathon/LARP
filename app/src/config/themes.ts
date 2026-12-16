/**
 * The theme registry: the one list of themes. Colours are NOT here. Each theme's colour tokens live in
 * src/app/globals.css under [data-theme="<id>"], so a component never hard-codes a colour. This file
 * holds only what code needs to know: ids, names, and whether a theme is light or dark.
 *
 * Adding a theme: add its id here, add its token block to globals.css (test/themes.test.ts then
 * checks its contrast), and nothing else.
 */
export const THEME_STORAGE_KEY = "theme";

export interface ThemeDef {
  id: string;
  label: string;
  /** One line shown in the theme menu */
  description: string;
  /** Light themes and dark themes pick different map basemaps, logo variants and browser chrome */
  scheme: "light" | "dark";
}

export const THEMES = [
  { id: "light", label: "Premium Light", description: "Clean Fjord blue on cool mist. The default.", scheme: "light" },
  { id: "dark", label: "Premium Dark", description: "Night blue with glacier accents, easy on the eyes.", scheme: "dark" },
  { id: "midnight", label: "Midnight", description: "Deep navy and sky blue for dim rooms and projectors.", scheme: "dark" },
  { id: "nature", label: "Pahad", description: "Hill-country greens, calm and soft.", scheme: "light" },
  { id: "dawn", label: "Himal Dawn", description: "Warm paper tones with Fjord blue, like first light on the peaks.", scheme: "light" },
] as const satisfies readonly ThemeDef[];

export type ThemeId = (typeof THEMES)[number]["id"];
export const DEFAULT_THEME: ThemeId = "light";

export function isThemeId(v: unknown): v is ThemeId {
  return typeof v === "string" && THEMES.some((t) => t.id === v);
}

export function themeById(id: string | null | undefined): (typeof THEMES)[number] {
  return THEMES.find((t) => t.id === id) ?? THEMES[0];
}

/**
 * Runs in <head> before first paint so there is no flash of the wrong theme. A saved theme wins; with
 * none saved, the operating system's dark preference picks Premium Dark. Sets data-theme and data-scheme.
 * Kept as a string because it must run before React; it reads the same registry, so it cannot drift.
 */
export function themeInitScript(): string {
  const schemes: Record<string, string> = Object.fromEntries(THEMES.map((t) => [t.id, t.scheme]));
  return `(function(){try{var S=${JSON.stringify(schemes)};var t=localStorage.getItem(${JSON.stringify(THEME_STORAGE_KEY)});if(!t||!S[t])t=window.matchMedia("(prefers-color-scheme: dark)").matches?"dark":${JSON.stringify(DEFAULT_THEME)};var e=document.documentElement;e.setAttribute("data-theme",t);e.setAttribute("data-scheme",S[t])}catch(e){}})()`;
}
