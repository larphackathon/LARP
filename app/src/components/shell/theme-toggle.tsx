"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { Check, Palette } from "lucide-react";
import { DEFAULT_THEME, THEMES, THEME_STORAGE_KEY, isThemeId, themeById, type ThemeId } from "@/config/themes";
import { cn } from "@/lib/cn";

function subscribe(cb: () => void) {
  const obs = new MutationObserver(cb);
  obs.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
  return () => obs.disconnect();
}
const getTheme = (): ThemeId => {
  const t = document.documentElement.getAttribute("data-theme");
  return isThemeId(t) ? t : DEFAULT_THEME;
};

/** Applies a theme to <html>, fades colours for a moment, and remembers the choice. */
function applyTheme(id: ThemeId) {
  const root = document.documentElement;
  root.classList.add("theme-fade");
  root.setAttribute("data-theme", id);
  root.setAttribute("data-scheme", themeById(id).scheme);
  window.setTimeout(() => root.classList.remove("theme-fade"), 300);
  try {
    localStorage.setItem(THEME_STORAGE_KEY, id);
  } catch {
    /* storage unavailable: the theme still applies for this visit */
  }
}

/**
 * Theme menu. Each option previews itself through a nested `data-theme`, so the swatch uses the
 * theme's real tokens rather than copies of them.
 */
export function ThemeToggle() {
  const current = useSyncExternalStore(subscribe, getTheme, () => DEFAULT_THEME);
  const [open, setOpen] = useState(false);
  const wrap = useRef<HTMLDivElement>(null);

  // Another tab changed the theme: follow it.
  useEffect(() => {
    const onStorage = (e: StorageEvent) => {
      if (e.key === THEME_STORAGE_KEY && isThemeId(e.newValue)) applyTheme(e.newValue);
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, []);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    const onDown = (e: PointerEvent) => {
      if (wrap.current && !wrap.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("keydown", onKey);
    document.addEventListener("pointerdown", onDown);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("pointerdown", onDown);
    };
  }, [open]);

  const active = themeById(current);

  return (
    <div ref={wrap} className="relative">
      <button
        type="button"
        aria-expanded={open}
        aria-controls="theme-menu"
        aria-label={`Theme: ${active.label}. Change theme`}
        title={`Theme: ${active.label}`}
        onClick={() => setOpen((o) => !o)}
        className="press inline-flex size-10 items-center justify-center rounded-control text-ink-2 hover:bg-surface-2 hover:text-ink"
      >
        <Palette className="size-4" aria-hidden="true" />
      </button>
      {open && (
        <div
          id="theme-menu"
          role="radiogroup"
          aria-label="Theme"
          className="fixed top-16 right-2 left-2 z-40 rounded-panel border glass-strong menu-enter p-1.5 shadow-overlay sm:absolute sm:top-full sm:right-0 sm:left-auto sm:mt-2 sm:w-[25rem]"
        >
          {THEMES.map((t) => {
            const selected = t.id === current;
            return (
              <button
                key={t.id}
                type="button"
                role="radio"
                aria-checked={selected}
                onClick={() => {
                  applyTheme(t.id);
                  setOpen(false);
                }}
                className={cn(
                  "flex w-full items-center gap-3 rounded-control px-3 py-2.5 text-left hover:bg-surface-2",
                  selected && "bg-accent-soft",
                )}
              >
                <span
                  data-theme={t.id}
                  aria-hidden="true"
                  className="flex h-10 w-12 shrink-0 items-end rounded-control border border-line-strong bg-bg p-1.5"
                >
                  <span className="flex h-full w-full flex-col justify-between rounded-[5px] bg-surface p-1 shadow-card">
                    <span className="h-1 w-5 rounded-full bg-ink" />
                    <span className="h-1.5 w-3 rounded-full bg-accent" />
                  </span>
                </span>
                <span className="min-w-0 flex-1">
                  <span className={cn("block text-body font-medium", selected ? "text-accent-strong" : "text-ink")}>{t.label}</span>
                  <span className="block text-small text-ink-2">{t.description}</span>
                </span>
                {selected && <Check className="size-4 shrink-0 text-accent-strong" aria-hidden="true" />}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
